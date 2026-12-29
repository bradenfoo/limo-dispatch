#!/usr/bin/env python3
"""
Limo Dispatch - Online Version
Uses PostgreSQL on Render (persistent) or SQLite locally
"""

from flask import Flask, request, jsonify, session, send_from_directory
from flask_cors import CORS
import hashlib
import secrets
import os
from datetime import datetime, timedelta
from functools import wraps
from urllib.parse import urlparse

app = Flask(__name__, static_folder='public', static_url_path='')
app.secret_key = os.environ.get('SECRET_KEY', 'limo-dispatch-secret-key-change-me')
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
app.config['SESSION_COOKIE_SECURE'] = os.environ.get('RENDER', '') == 'true'
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(days=30)

CORS(app, supports_credentials=True)

DATABASE_URL = os.environ.get('DATABASE_URL', '')
USE_PG = bool(DATABASE_URL)

if USE_PG:
    import psycopg2
    import psycopg2.extras
    # Render uses postgres:// but psycopg2 wants postgresql://
    if DATABASE_URL.startswith('postgres://'):
        DATABASE_URL = DATABASE_URL.replace('postgres://', 'postgresql://', 1)
else:
    import sqlite3
    DB_PATH = os.path.join(os.path.dirname(__file__), 'data', 'limo.db')


def get_db():
    if USE_PG:
        conn = psycopg2.connect(DATABASE_URL)
        return conn
    else:
        os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        return conn


def dict_row(cursor, row):
    """Convert row to dict for both PG and SQLite."""
    if row is None:
        return None
    if USE_PG:
        cols = [d[0] for d in cursor.description]
        return dict(zip(cols, row))
    return dict(row)


def fetchone_dict(cur):
    row = cur.fetchone()
    if row is None:
        return None
    if USE_PG:
        cols = [d[0] for d in cur.description]
        return dict(zip(cols, row))
    return dict(row)


def fetchall_dict(cur):
    rows = cur.fetchall()
    if USE_PG:
        cols = [d[0] for d in cur.description]
        return [dict(zip(cols, r)) for r in rows]
    return [dict(r) for r in rows]


def q(sql):
    """Convert ? placeholders to %s for PostgreSQL."""
    if USE_PG:
        return sql.replace('?', '%s')
    return sql


def init_db():
    conn = get_db()
    c = conn.cursor()

    if USE_PG:
        c.execute('''
            CREATE TABLE IF NOT EXISTS users (
                id SERIAL PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('admin', 'driver')),
                name TEXT NOT NULL,
                phone TEXT,
                plate TEXT,
                vehicle_model TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        c.execute('''
            CREATE TABLE IF NOT EXISTS jobs (
                id SERIAL PRIMARY KEY,
                booking_id TEXT NOT NULL,
                date TEXT NOT NULL,
                time TEXT NOT NULL,
                type TEXT NOT NULL,
                flight TEXT,
                pickup TEXT,
                dropoff TEXT,
                guest TEXT NOT NULL,
                notes TEXT,
                driver_id INTEGER REFERENCES users(id),
                status TEXT DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        c.execute('''
            CREATE TABLE IF NOT EXISTS schedules (
                id SERIAL PRIMARY KEY,
                driver_id INTEGER NOT NULL REFERENCES users(id),
                title TEXT NOT NULL,
                date TEXT NOT NULL,
                time TEXT,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
    else:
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
        for col in ['phone', 'plate', 'vehicle_model']:
            try:
                c.execute(f'ALTER TABLE users ADD COLUMN {col} TEXT')
            except Exception:
                pass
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

    # Ensure admin account
    admin_pw = hashlib.sha256('202202'.encode()).hexdigest()
    c.execute(q("SELECT id FROM users WHERE role = 'admin' LIMIT 1"))
    existing = fetchone_dict(c)
    if existing:
        c.execute(q("UPDATE users SET username = ?, password_hash = ?, name = ? WHERE id = ?"),
                  ('sgluxe', admin_pw, 'SG Luxe Admin', existing['id']))
    else:
        c.execute(q("INSERT INTO users (username, password_hash, role, name) VALUES (?, ?, ?, ?)"),
                  ('sgluxe', admin_pw, 'admin', 'SG Luxe Admin'))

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
    c = conn.cursor()
    c.execute(q('SELECT * FROM users WHERE username = ?'), (username,))
    user = fetchone_dict(c)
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
    conn = get_db()
    c = conn.cursor()
    c.execute(q("SELECT id, username, name, role, phone, plate, vehicle_model FROM users WHERE id = ?"), (session['user_id'],))
    row = fetchone_dict(c)
    conn.close()
    if not row:
        return jsonify({'error': 'User not found'}), 404
    return jsonify(row)


# ---------- Drivers ----------
@app.route('/api/drivers', methods=['GET'])
@login_required
def list_drivers():
    conn = get_db()
    c = conn.cursor()
    c.execute(q("SELECT id, username, name, role, phone, plate, vehicle_model FROM users WHERE role = 'driver' ORDER BY name"))
    rows = fetchall_dict(c)
    conn.close()
    return jsonify(rows)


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
    c = conn.cursor()
    try:
        c.execute(q('''INSERT INTO users (username, password_hash, role, name, phone, plate, vehicle_model)
                       VALUES (?, ?, ?, ?, ?, ?, ?)'''),
                  (username, hash_password(password), 'driver', name, phone, plate, vehicle_model))
        conn.commit()
        if USE_PG:
            c.execute("SELECT lastval()")
            user_id = c.fetchone()[0]
        else:
            user_id = c.lastrowid
        conn.close()
        return jsonify({
            'id': user_id, 'username': username, 'name': name, 'role': 'driver',
            'phone': phone, 'plate': plate, 'vehicle_model': vehicle_model
        })
    except Exception as e:
        conn.close()
        if 'unique' in str(e).lower() or 'UNIQUE' in str(e):
            return jsonify({'error': 'Username already exists'}), 400
        return jsonify({'error': str(e)}), 400


@app.route('/api/drivers/<int:driver_id>', methods=['DELETE'])
@admin_required
def delete_driver(driver_id):
    conn = get_db()
    c = conn.cursor()
    c.execute(q('UPDATE jobs SET driver_id = NULL WHERE driver_id = ?'), (driver_id,))
    c.execute(q("DELETE FROM users WHERE id = ? AND role = 'driver'"), (driver_id,))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


# ---------- Jobs ----------
@app.route('/api/jobs', methods=['GET'])
@login_required
def list_jobs():
    date_filter = request.args.get('date')
    conn = get_db()
    c = conn.cursor()

    if session['role'] == 'admin':
        sql = 'SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id'
        params = []
    else:
        sql = 'SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id WHERE j.driver_id = ?'
        params = [session['user_id']]

    today = datetime.now().strftime('%Y-%m-%d')
    tomorrow = (datetime.now() + timedelta(days=1)).strftime('%Y-%m-%d')

    if date_filter and date_filter != 'all':
        if date_filter == 'today':
            sql += (' AND' if 'WHERE' in sql else ' WHERE') + ' j.date = ?'
            params.append(today)
        elif date_filter == 'tomorrow':
            sql += (' AND' if 'WHERE' in sql else ' WHERE') + ' j.date = ?'
            params.append(tomorrow)
        else:
            sql += (' AND' if 'WHERE' in sql else ' WHERE') + ' j.date = ?'
            params.append(date_filter)

    sql += ' ORDER BY j.date, j.time'
    c.execute(q(sql), params)
    rows = fetchall_dict(c)
    conn.close()
    return jsonify(rows)


@app.route('/api/jobs', methods=['POST'])
@admin_required
def create_job():
    data = request.json or {}
    required = ['booking_id', 'date', 'time', 'type', 'guest']
    for f in required:
        if not data.get(f):
            return jsonify({'error': f'{f} is required'}), 400

    driver_id = data.get('driver_id') or None
    status = 'accepted' if driver_id else 'pending'

    conn = get_db()
    c = conn.cursor()
    c.execute(q('''
        INSERT INTO jobs (booking_id, date, time, type, flight, pickup, dropoff, guest, notes, driver_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    '''), (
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
    if USE_PG:
        c.execute("SELECT lastval()")
        job_id = c.fetchone()[0]
    else:
        job_id = c.lastrowid

    c.execute(q('SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id WHERE j.id = ?'), (job_id,))
    job = fetchone_dict(c)
    conn.close()
    return jsonify(job), 201


@app.route('/api/jobs/<int:job_id>', methods=['PUT'])
@admin_required
def update_job(job_id):
    data = request.json or {}
    conn = get_db()
    c = conn.cursor()
    c.execute(q('SELECT * FROM jobs WHERE id = ?'), (job_id,))
    job = fetchone_dict(c)
    if not job:
        conn.close()
        return jsonify({'error': 'Job not found'}), 404

    c.execute(q('''
        UPDATE jobs SET
            booking_id = ?, date = ?, time = ?, type = ?, flight = ?,
            pickup = ?, dropoff = ?, guest = ?, notes = ?, driver_id = ?
        WHERE id = ?
    '''), (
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
    c.execute(q('SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id WHERE j.id = ?'), (job_id,))
    updated = fetchone_dict(c)
    conn.close()
    return jsonify(updated)


@app.route('/api/jobs/<int:job_id>/status', methods=['PUT'])
@login_required
def update_status(job_id):
    data = request.json or {}
    status = data.get('status')
    allowed = ['pending', 'accepted', 'enroute', 'completed', 'cancelled']
    if status not in allowed:
        return jsonify({'error': 'Invalid status'}), 400

    conn = get_db()
    c = conn.cursor()
    c.execute(q('SELECT * FROM jobs WHERE id = ?'), (job_id,))
    job = fetchone_dict(c)
    if not job:
        conn.close()
        return jsonify({'error': 'Job not found'}), 404

    if session['role'] == 'driver' and job['driver_id'] != session['user_id']:
        conn.close()
        return jsonify({'error': 'Not your job'}), 403

    c.execute(q('UPDATE jobs SET status = ? WHERE id = ?'), (status, job_id))
    conn.commit()
    c.execute(q('SELECT j.*, u.name as driver_name FROM jobs j LEFT JOIN users u ON j.driver_id = u.id WHERE j.id = ?'), (job_id,))
    updated = fetchone_dict(c)
    conn.close()
    return jsonify(updated)


@app.route('/api/jobs/<int:job_id>', methods=['DELETE'])
@admin_required
def delete_job(job_id):
    conn = get_db()
    c = conn.cursor()
    c.execute(q('DELETE FROM jobs WHERE id = ?'), (job_id,))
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
    c = conn.cursor()
    c.execute(q('SELECT * FROM schedules WHERE driver_id = ? ORDER BY date, time'), (session['user_id'],))
    rows = fetchall_dict(c)
    conn.close()
    return jsonify(rows)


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
    c = conn.cursor()
    c.execute(q('INSERT INTO schedules (driver_id, title, date, time, notes) VALUES (?, ?, ?, ?, ?)'),
              (session['user_id'], title, date, (data.get('time') or '').strip() or None, (data.get('notes') or '').strip() or None))
    conn.commit()
    if USE_PG:
        c.execute("SELECT lastval()")
        sid = c.fetchone()[0]
    else:
        sid = c.lastrowid
    c.execute(q('SELECT * FROM schedules WHERE id = ?'), (sid,))
    row = fetchone_dict(c)
    conn.close()
    return jsonify(row), 201


@app.route('/api/schedules/<int:sid>', methods=['PUT'])
@login_required
def update_schedule(sid):
    if session['role'] != 'driver':
        return jsonify({'error': 'Drivers only'}), 403
    data = request.json or {}
    title = (data.get('title') or '').strip()
    date = data.get('date') or ''
    if not title or not date:
        return jsonify({'error': 'Title and date required'}), 400
    conn = get_db()
    c = conn.cursor()
    c.execute(q('''UPDATE schedules SET title = ?, date = ?, time = ?, notes = ?
                   WHERE id = ? AND driver_id = ?'''),
              (title, date, (data.get('time') or '').strip() or None,
               (data.get('notes') or '').strip() or None, sid, session['user_id']))
    conn.commit()
    conn.close()
    return jsonify({'ok': True})


@app.route('/api/schedules/<int:sid>', methods=['DELETE'])
@login_required
def delete_schedule(sid):
    if session['role'] != 'driver':
        return jsonify({'error': 'Drivers only'}), 403
    conn = get_db()
    c = conn.cursor()
    c.execute(q('DELETE FROM schedules WHERE id = ? AND driver_id = ?'), (sid, session['user_id']))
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
    print(f'Limo Dispatch Online running on port {port} (DB: {"PostgreSQL" if USE_PG else "SQLite"})')
    app.run(host='0.0.0.0', port=port, debug=False)
