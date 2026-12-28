#!/usr/bin/env python3
"""
Limo Dispatch - Online Version
Admin + Driver job assignment system
"""

from flask import Flask, request, jsonify, session, send_from_directory
from flask_cors import CORS
import sqlite3
import hashlib
import secrets
import os
from datetime import datetime, timedelta
from functools import wraps

app = Flask(__name__, static_folder='public', static_url_path='')
app.secret_key = os.environ.get('SECRET_KEY', secrets.token_hex(32))
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
app.config['SESSION_COOKIE_SECURE'] = os.environ.get('RENDER', '') == 'true'
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(days=30)

CORS(app, supports_credentials=True)

DB_PATH = os.path.join(os.path.dirname(__file__), 'data', 'limo.db')

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = get_db()
    c = conn.cursor()

    c.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('admin', 'driver')),
            name TEXT NOT NULL,
            phone TEXT,
            plate TEXT,
            vehicle_model TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    ''')

    # Add new columns if upgrading from older version
    for col, coltype in [('phone', 'TEXT'), ('plate', 'TEXT'), ('vehicle_model', 'TEXT')]:
        try:
            c.execute(f'ALTER TABLE users ADD COLUMN {col} {coltype}')
        except sqlite3.OperationalError:
            pass  # column already exists

    c.execute('''
        CREATE TABLE IF NOT EXISTS jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            booking_id TEXT NOT NULL,
            date TEXT NOT NULL,
            time TEXT NOT NULL,
            type TEXT NOT NULL,
            flight TEXT,
            pickup TEXT,
            dropoff TEXT,
            guest TEXT NOT NULL,
            notes TEXT,
            driver_id INTEGER,
            status TEXT DEFAULT 'pending',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (driver_id) REFERENCES users(id)
        )
    ''')

    # Personal schedule for drivers (own use only)
    c.execute('''
        CREATE TABLE IF NOT EXISTS schedules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            driver_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            date TEXT NOT NULL,
            time TEXT,
            notes TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (driver_id) REFERENCES users(id)
        )
    ''')

    # Ensure admin account is always sgluxe / 202202
    admin_pw = hashlib.sha256('202202'.encode()).hexdigest()
    c.execute("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    existing_admin = c.fetchone()
    if existing_admin:
        c.execute(
            "UPDATE users SET username = ?, password_hash = ?, name = ? WHERE id = ?",
            ('sgluxe', admin_pw, 'SG Luxe Admin', existing_admin['id'])
        )
    else:
        c.execute(
            'INSERT INTO users (username, password_hash, role, name) VALUES (?, ?, ?, ?)',
            ('sgluxe', admin_pw, 'admin', 'SG Luxe Admin')
        )

    # Seed sample drivers only if no drivers exist
    c.execute("SELECT COUNT(*) as cnt FROM users WHERE role = 'driver'")
    if c.fetchone()['cnt'] == 0:
        pw1 = hashlib.sha256('driver123'.encode()).hexdigest()
        c.execute(
            'INSERT INTO users (username, password_hash, role, name) VALUES (?, ?, ?, ?)',
            ('driver1', pw1, 'driver', 'Driver One')
        )
        c.execute(
            'INSERT INTO users (username, password_hash, role, name) VALUES (?, ?, ?, ?)',
            ('driver2', pw1, 'driver', 'Driver Two')
        )

    # Seed sample jobs only if no jobs exist
    c.execute('SELECT COUNT(*) as cnt FROM jobs')
    if c.fetchone()['cnt'] == 0:
        c.execute("SELECT id FROM users WHERE username = 'driver1'")
        driver_row = c.fetchone()
        driver_id = driver_row['id'] if driver_row else None

        c.execute('''
            INSERT INTO jobs (booking_id, date, time, type, flight, pickup, dropoff, guest, driver_id, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', ('SPP85802', '2026-12-30', '23:30', 'Arrival', 'SQ713',
              'Changi Airport (Arrival Hall)', '33 Keppel Bay View, Singapore 098419',
              'Ng Yu-Ying', driver_id, 'pending'))

        c.execute('''
            INSERT INTO jobs (booking_id, date, time, type, flight, pickup, dropoff, guest, driver_id, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', ('SPP40940', '2026-12-30', '22:50', 'Departure', 'SQ656',
              '3 Park Vale, Singapore 288562', 'Changi Airport (Departure)',
              'Bee Ann Koh', driver_id, 'pending'))

    conn.commit()
    conn.close()

def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()

def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'Not logged in'}), 401
        return f(*args, **kwargs)
    return decorated

def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session or session.get('role') != 'admin':
            return jsonify({'error': 'Admin only'}), 403
        return f(*args, **kwargs)
    return decorated

# ---------- Auth ----------
@app.route('/api/login', methods=['POST'])
def login():
    data = request.json or {}
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''

    conn = get_db()
    user = conn.execute(
        'SELECT * FROM users WHERE username = ?', (username,)
    ).fetchone()
    conn.close()

    if not user or user['password_hash'] != hash_password(password):
        return jsonify({'error': 'Invalid username or password'}), 401

    session.permanent = True
    session['user_id'] = user['id']
    session['role'] = user['role']
    session['name'] = user['name']
    session['username'] = user['username']

    return jsonify({
        'id': user['id'],
        'username': user['username'],
        'name': user['name'],
        'role': user['role']
    })

@app.route('/api/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({'ok': True})

@app.route('/api/me')
def me():
    if 'user_id' not in session:
        return jsonify({'error': 'Not logged in'}), 401
    return jsonify({
        'id': session['user_id'],
        'username': session['username'],
        'name': session['name'],
        'role': session['role']
    })

# ---------- Drivers (Admin) ----------
@app.route('/api/drivers', methods=['GET'])
@login_required
def list_drivers():
    conn = get_db()
    rows = conn.execute(
        "SELECT id, username, name, role, phone, plate, vehicle_model FROM users WHERE role = 'driver' ORDER BY name"
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/drivers', methods=['POST'])
@admin_required
def add_driver():
    data = request.json or {}
    name = (data.get('name') or '').strip()
    username = (data.get('username') or '').strip().lower()
    password = data.get('password') or ''
    phone = (data.get('phone') or '').strip() or None
    plate = (data.get('plate') or '').strip().upper() or None
    vehicle_model = (data.get('vehicle_model') or '').strip() or None

    if not name or not username or not password:
        return jsonify({'error': 'Name, username and password required'}), 400

    conn = get_db()
    try:
        conn.execute(
            '''INSERT INTO users (username, password_hash, role, name, phone, plate, vehicle_model)
               VALUES (?, ?, ?, ?, ?, ?, ?)''',
            (username, hash_password(password), 'driver', name, phone, plate, vehicle_model)
        )
        conn.commit()
        user_id = conn.execute('SELECT last_insert_rowid()').fetchone()[0]
        conn.close()
        return jsonify({
            'id': user_id, 'username': username, 'name': name, 'role': 'driver',
            'phone': phone, 'plate': plate, 'vehicle_model': vehicle_model
        })
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({'error': 'Username already exists'}), 400

@app.route('/api/drivers/<int:driver_id>', methods=['DELETE'])
@admin_required
def delete_driver(driver_id):
    conn = get_db()
    conn.execute('UPDATE jobs SET driver_id = NULL WHERE driver_id = ?', (driver_id,))
    conn.execute("DELETE FROM users WHERE id = ? AND role = 'driver'", (driver_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})

# ---------- Jobs ----------
@app.route('/api/jobs', methods=['GET'])
@login_required
def list_jobs():
    date_filter = request.args.get('date')  # all | today | tomorrow | YYYY-MM-DD
    conn = get_db()

    if session['role'] == 'admin':
        query = 'SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id'
        params = []
    else:
        query = 'SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id WHERE j.driver_id = ?'
        params = [session['user_id']]

    if date_filter and date_filter != 'all':
        today = datetime.now().strftime('%Y-%m-%d')
        tomorrow = (datetime.now() + timedelta(days=1)).strftime('%Y-%m-%d')
        if date_filter == 'today':
            query += ' AND j.date = ?' if 'WHERE' in query else ' WHERE j.date = ?'
            params.append(today)
        elif date_filter == 'tomorrow':
            query += ' AND j.date = ?' if 'WHERE' in query else ' WHERE j.date = ?'
            params.append(tomorrow)
        else:
            query += ' AND j.date = ?' if 'WHERE' in query else ' WHERE j.date = ?'
            params.append(date_filter)

    query += ' ORDER BY j.date, j.time'
    rows = conn.execute(query, params).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/jobs', methods=['POST'])
@admin_required
def create_job():
    data = request.json or {}
    required = ['booking_id', 'date', 'time', 'type', 'guest']
    for f in required:
        if not data.get(f):
            return jsonify({'error': f'{f} is required'}), 400

    # Admin-assigned jobs go straight to accepted (no accept/decline needed)
    driver_id = data.get('driver_id') or None
    status = 'accepted' if driver_id else 'pending'

    conn = get_db()
    c = conn.execute('''
        INSERT INTO jobs (booking_id, date, time, type, flight, pickup, dropoff, guest, notes, driver_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ''', (
        data['booking_id'].strip().upper(),
        data['date'],
        data['time'],
        data['type'],
        (data.get('flight') or '').strip().upper() or None,
        (data.get('pickup') or '').strip() or None,
        (data.get('dropoff') or '').strip() or None,
        data['guest'].strip(),
        (data.get('notes') or '').strip() or None,
        driver_id,
        status
    ))
    conn.commit()
    job_id = c.lastrowid
    job = conn.execute(
        'SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id WHERE j.id = ?',
        (job_id,)
    ).fetchone()
    conn.close()
    return jsonify(dict(job)), 201

@app.route('/api/jobs/<int:job_id>', methods=['PUT'])
@admin_required
def update_job(job_id):
    data = request.json or {}
    conn = get_db()
    job = conn.execute('SELECT * FROM jobs WHERE id = ?', (job_id,)).fetchone()
    if not job:
        conn.close()
        return jsonify({'error': 'Job not found'}), 404

    conn.execute('''
        UPDATE jobs SET
            booking_id = ?, date = ?, time = ?, type = ?, flight = ?,
            pickup = ?, dropoff = ?, guest = ?, notes = ?, driver_id = ?
        WHERE id = ?
    ''', (
        data.get('booking_id', job['booking_id']).strip().upper(),
        data.get('date', job['date']),
        data.get('time', job['time']),
        data.get('type', job['type']),
        (data.get('flight') or '').strip().upper() or None,
        (data.get('pickup') or '').strip() or None,
        (data.get('dropoff') or '').strip() or None,
        data.get('guest', job['guest']).strip(),
        (data.get('notes') or '').strip() or None,
        data.get('driver_id', job['driver_id']),
        job_id
    ))
    conn.commit()
    updated = conn.execute(
        'SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id WHERE j.id = ?',
        (job_id,)
    ).fetchone()
    conn.close()
    return jsonify(dict(updated))

@app.route('/api/jobs/<int:job_id>/status', methods=['PUT'])
@login_required
def update_status(job_id):
    data = request.json or {}
    status = data.get('status')
    allowed = ['pending', 'accepted', 'enroute', 'completed', 'cancelled']
    if status not in allowed:
        return jsonify({'error': 'Invalid status'}), 400

    conn = get_db()
    job = conn.execute('SELECT * FROM jobs WHERE id = ?', (job_id,)).fetchone()
    if not job:
        conn.close()
        return jsonify({'error': 'Job not found'}), 404

    # Drivers can only update their own jobs
    if session['role'] == 'driver' and job['driver_id'] != session['user_id']:
        conn.close()
        return jsonify({'error': 'Not your job'}), 403

    conn.execute('UPDATE jobs SET status = ? WHERE id = ?', (status, job_id))
    conn.commit()
    updated = conn.execute(
        'SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id WHERE j.id = ?',
        (job_id,)
    ).fetchone()
    conn.close()
    return jsonify(dict(updated))

@app.route('/api/jobs/<int:job_id>', methods=['DELETE'])
@admin_required
def delete_job(job_id):
    conn = get_db()
    conn.execute('DELETE FROM jobs WHERE id = ?', (job_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})

# ---------- Driver Personal Schedule ----------
@app.route('/api/schedules', methods=['GET'])
@login_required
def list_schedules():
    if session['role'] != 'driver':
        return jsonify({'error': 'Drivers only'}), 403
    conn = get_db()
    rows = conn.execute(
        'SELECT * FROM schedules WHERE driver_id = ? ORDER BY date, time',
        (session['user_id'],)
    ).fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route('/api/schedules', methods=['POST'])
@login_required
def create_schedule():
    if session['role'] != 'driver':
        return jsonify({'error': 'Drivers only'}), 403
    data = request.json or {}
    title = (data.get('title') or '').strip()
    date = data.get('date') or ''
    if not title or not date:
        return jsonify({'error': 'Title and date required'}), 400
    conn = get_db()
    c = conn.execute(
        'INSERT INTO schedules (driver_id, title, date, time, notes) VALUES (?, ?, ?, ?, ?)',
        (session['user_id'], title, date, (data.get('time') or '').strip() or None, (data.get('notes') or '').strip() or None)
    )
    conn.commit()
    sid = c.lastrowid
    row = conn.execute('SELECT * FROM schedules WHERE id = ?', (sid,)).fetchone()
    conn.close()
    return jsonify(dict(row)), 201

@app.route('/api/schedules/<int:sid>', methods=['DELETE'])
@login_required
def delete_schedule(sid):
    if session['role'] != 'driver':
        return jsonify({'error': 'Drivers only'}), 403
    conn = get_db()
    conn.execute('DELETE FROM schedules WHERE id = ? AND driver_id = ?', (sid, session['user_id']))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})

# ---------- Serve frontend ----------
@app.route('/')
def index():
    return send_from_directory('public', 'index.html')

@app.route('/<path:path>')
def static_files(path):
    return send_from_directory('public', path)

if __name__ == '__main__':
    init_db()
    port = int(os.environ.get('PORT', 5000))
    print(f'Limo Dispatch Online running on port {port}')
    app.run(host='0.0.0.0', port=port, debug=False)
