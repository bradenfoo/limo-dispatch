// Limo Dispatch - Online Version
const API = '/api';

let currentUser = null;

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function formatDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' });
}

function statusBadge(status) {
  const map = {
    pending: 'status-pending', accepted: 'status-accepted', enroute: 'status-enroute',
    completed: 'status-completed', cancelled: 'status-cancelled'
  };
  const labels = {
    pending: 'Pending', accepted: 'Accepted', enroute: 'En Route',
    completed: 'Completed', cancelled: 'Cancelled'
  };
  return `<span class="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${map[status] || ''}">${labels[status] || status}</span>`;
}

function jobCardHTML(job, isAdmin = false) {
  const driverName = job.driver_name || 'Unassigned';
  let actions = '';

  if (!isAdmin) {
    // Calendar style only — no status buttons, just copy
    actions = `<div class="mt-3">
      <button onclick="copyJobCard(${job.id})" class="w-full bg-green-600 hover:bg-green-700 text-white py-2 rounded-xl text-sm font-medium">Copy Job Card</button>
    </div>`;
  } else {
    actions = `<div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-500">
      <span>Driver: <strong class="text-gray-800">${driverName}</strong></span>
      <div class="flex items-center gap-2 flex-wrap">
        <button onclick="openOriginalCard(${job.id})" class="text-green-600 hover:underline text-xs font-medium">View Card</button>
        <button onclick="openEditJob(${job.id})" class="text-blue-600 hover:underline text-xs font-medium">Edit</button>
        <button onclick="deleteJob(${job.id})" class="text-red-500 hover:underline text-xs font-medium">Delete</button>
        <select onchange="adminChangeStatus(${job.id}, this.value)" class="text-xs border rounded-lg px-2 py-1">
          <option value="pending" ${job.status==='pending'?'selected':''}>Pending</option>
          <option value="accepted" ${job.status==='accepted'?'selected':''}>Accepted</option>
          <option value="enroute" ${job.status==='enroute'?'selected':''}>En Route</option>
          <option value="completed" ${job.status==='completed'?'selected':''}>Completed</option>
          <option value="cancelled" ${job.status==='cancelled'?'selected':''}>Cancelled</option>
        </select>
      </div>
    </div>`;
  }

  const typeLine = job.flight 
    ? `${job.type} (<a href="https://www.google.com/search?q=${encodeURIComponent(job.flight + ' flight status')}" target="_blank" rel="noopener" class="text-blue-600 underline hover:text-blue-800">${job.flight}</a>)`
    : job.type;

  return `
    <div class="job-card bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      <div class="bg-brand-800 text-white px-4 py-3 flex items-center justify-between">
        <div class="font-bold tracking-wide">${job.booking_id}</div>
        ${statusBadge(job.status)}
      </div>
      <div class="p-4 space-y-2.5">
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-gray-400 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
          <div>
            <div class="font-semibold text-gray-900">${formatDate(job.date)} · ${job.time}</div>
            <div class="text-sm text-brand-700 font-medium">${typeLine}</div>
          </div>
        </div>
        ${job.pickup ? `
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-green-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          <div>
            <div class="text-xs text-gray-500 uppercase tracking-wide">Pick up</div>
            <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.pickup)}" target="_blank" rel="noopener" class="text-blue-600 hover:underline font-medium">${job.pickup}</a>
          </div>
        </div>` : ''}
        ${job.dropoff ? `
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-red-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          <div>
            <div class="text-xs text-gray-500 uppercase tracking-wide">Drop off</div>
            <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.dropoff)}" target="_blank" rel="noopener" class="text-blue-600 hover:underline font-medium">${job.dropoff}</a>
          </div>
        </div>` : ''}
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-gray-400 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
          <div>
            <div class="text-xs text-gray-500 uppercase tracking-wide">Guest</div>
            <div class="text-gray-900 font-medium">${job.guest}</div>
          </div>
        </div>
        ${job.notes ? `<div class="pt-2 border-t border-gray-100 text-sm text-gray-600"><span class="font-medium">Notes:</span> ${job.notes}</div>` : ''}
        ${actions}
      </div>
    </div>`;
}

// ---------- Auth ----------
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('login-btn');
  const err = document.getElementById('login-error');
  btn.disabled = true;
  btn.textContent = 'Signing in...';
  err.classList.add('hidden');

  try {
    const user = await api('/login', {
      method: 'POST',
      body: JSON.stringify({
        username: document.getElementById('login-username').value.trim(),
        password: document.getElementById('login-password').value
      })
    });
    currentUser = user;
    showApp(user);
  } catch (ex) {
    err.textContent = ex.message;
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign In';
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  try { await api('/logout', { method: 'POST' }); } catch (_) {}
  currentUser = null;
  document.getElementById('app').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
  document.getElementById('login-form').reset();
});

function showApp(user) {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  document.getElementById('header-title').textContent = user.name;
  document.getElementById('header-subtitle').textContent = user.role === 'admin' ? 'Admin' : 'Driver';

  if (user.role === 'admin') {
    document.getElementById('admin-view').classList.remove('hidden');
    document.getElementById('driver-view').classList.add('hidden');
    switchAdminTab('jobs');
  } else {
    document.getElementById('admin-view').classList.add('hidden');
    document.getElementById('driver-view').classList.remove('hidden');
    // Show vehicle details
    const details = document.getElementById('driver-vehicle-details');
    if (details) {
      const parts = [];
      if (user.plate) parts.push(`<span class="font-medium">${user.plate}</span>`);
      if (user.vehicle_model) parts.push(user.vehicle_model);
      if (user.phone) parts.push(`📞 ${user.phone}`);
      details.innerHTML = parts.length ? parts.join(' · ') : 'No vehicle details set';
    }
    renderDriverCombined();
  }
}

// ---------- Admin Tabs ----------
document.querySelectorAll('.admin-tab').forEach(btn => {
  btn.addEventListener('click', () => switchAdminTab(btn.dataset.tab));
});

function switchAdminTab(tab) {
  document.querySelectorAll('.admin-tab').forEach(b => {
    b.classList.remove('bg-brand-600', 'text-white');
    b.classList.add('bg-gray-200', 'text-gray-700');
  });
  const active = document.querySelector(`.admin-tab[data-tab="${tab}"]`);
  if (active) {
    active.classList.add('bg-brand-600', 'text-white');
    active.classList.remove('bg-gray-200', 'text-gray-700');
  }
  document.getElementById('admin-jobs').classList.toggle('hidden', tab !== 'jobs');
  document.getElementById('admin-create').classList.toggle('hidden', tab !== 'create');
  document.getElementById('admin-drivers').classList.toggle('hidden', tab !== 'drivers');
  if (tab === 'jobs') renderAdminJobs();
  if (tab === 'drivers') renderDrivers();
  if (tab === 'create') populateDriverSelect();
}

async function renderAdminJobs() {
  const filter = document.getElementById('filter-date').value;
  try {
    const jobs = await api('/jobs?date=' + filter);
    const container = document.getElementById('admin-jobs-list');
    if (!jobs.length) {
      container.innerHTML = `<p class="text-center text-gray-500 py-10">No jobs found</p>`;
      return;
    }
    container.innerHTML = jobs.map(j => jobCardHTML(j, true)).join('');
  } catch (e) {
    console.error(e);
  }
}

document.getElementById('filter-date').addEventListener('change', renderAdminJobs);

async function adminChangeStatus(jobId, status) {
  try {
    await api(`/jobs/${jobId}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
    renderAdminJobs();
  } catch (e) { alert(e.message); }
}

async function updateStatus(jobId, status) {
  try {
    await api(`/jobs/${jobId}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
    renderDriverCombined();
  } catch (e) { alert(e.message); }
}

async function populateDriverSelect() {
  try {
    const drivers = await api('/drivers');
    const select = document.getElementById('driver-select');
    select.innerHTML = drivers.map(d => `<option value="${d.id}">${d.name} (${d.username})</option>`).join('')
      || '<option value="">No drivers yet</option>';
  } catch (e) { console.error(e); }
}

// Parse pasted WhatsApp-style job card
function parseJobCard(text) {
  const result = {
    booking_id: '',
    date: '',
    time: '',
    type: 'Other',
    flight: '',
    pickup: '',
    dropoff: '',
    guest: '',
    notes: ''
  };

  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const used = new Set();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Explicit labels (still supported)
    let m = line.match(/Booking\s*ID\s*[:\-]\s*(.+)/i);
    if (m) { result.booking_id = m[1].trim(); used.add(i); continue; }

    m = line.match(/^Guest\s*[:\-]\s*(.+)/i);
    if (m) { result.guest = m[1].trim(); used.add(i); continue; }

    // Date + Time
    m = line.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[,\s]+(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (m) {
      const months = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
      const day = m[1].padStart(2, '0');
      const month = String(months[m[2].toLowerCase().slice(0,3)]).padStart(2, '0');
      const year = m[3];
      let hour = parseInt(m[4], 10);
      const min = m[5];
      const ampm = (m[6] || '').toUpperCase();
      if (ampm === 'PM' && hour < 12) hour += 12;
      if (ampm === 'AM' && hour === 12) hour = 0;
      result.date = `${year}-${month}-${day}`;
      result.time = `${String(hour).padStart(2,'0')}:${min}`;
      used.add(i);
      continue;
    }

    // Arrival / Departure
    m = line.match(/^(Arrival|Departure|Transfer|Other)\s*(?:\(([^)]+)\))?/i);
    if (m) {
      result.type = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
      if (m[2]) result.flight = m[2].trim();
      used.add(i);
      continue;
    }

    // Pickup
    m = line.match(/^(?:Pick\s*up|Pickup)\s*[:\-]\s*(.+)/i);
    if (m) { result.pickup = m[1].trim(); used.add(i); continue; }

    // Drop off
    m = line.match(/^(?:Drop\s*off|Dropoff|Drop-off)\s*[:\-]\s*(.+)/i);
    if (m) { result.dropoff = m[1].trim(); used.add(i); continue; }

    // Notes
    m = line.match(/^Notes?\s*[:\-]\s*(.+)/i);
    if (m) { result.notes = m[1].trim(); used.add(i); continue; }
  }

  // Heuristic for unlabeled fields
  const unused = lines.filter((_, i) => !used.has(i));

  // First unused line that looks like a booking ID (alphanumeric, short)
  if (!result.booking_id) {
    const bid = unused.find(l => /^[A-Z0-9]{5,12}$/i.test(l));
    if (bid) {
      result.booking_id = bid.toUpperCase();
      used.add(lines.indexOf(bid));
    }
  }

  // Last unused line that looks like a name (has space or is not an address)
  if (!result.guest) {
    const candidates = unused.filter(l => 
      !/^\d/.test(l) && 
      !/(airport|street|road|lane|drive|avenue|crescent|view|park|bay|woodleigh|keppel)/i.test(l) &&
      l.length < 40
    );
    if (candidates.length) {
      result.guest = candidates[candidates.length - 1];
    }
  }

  // Defaults
  if (result.type === 'Arrival' && !result.pickup) {
    result.pickup = 'Changi Airport (Arrival Hall)';
  }
  if (result.type === 'Departure' && !result.dropoff) {
    result.dropoff = 'Changi Airport (Departure)';
  }

  return result;
}

document.getElementById('parse-job-btn').addEventListener('click', () => {
  const text = document.getElementById('paste-job-text').value.trim();
  if (!text) {
    alert('Please paste the job card text first.');
    return;
  }
  const parsed = parseJobCard(text);
  const form = document.getElementById('create-job-form');

  if (parsed.booking_id) form.booking_id.value = parsed.booking_id;
  if (parsed.date) form.date.value = parsed.date;
  if (parsed.time) form.time.value = parsed.time;
  if (parsed.type) form.type.value = parsed.type;
  if (parsed.flight) form.flight.value = parsed.flight;
  if (parsed.pickup) form.pickup.value = parsed.pickup;
  if (parsed.dropoff) form.dropoff.value = parsed.dropoff;
  if (parsed.guest) form.guest.value = parsed.guest;
  if (parsed.notes) form.notes.value = parsed.notes;

  alert('Fields filled! Please check and select a driver, then click Create & Assign Job.');
});

document.getElementById('create-job-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const body = {
    booking_id: form.booking_id.value,
    date: form.date.value,
    time: form.time.value,
    type: form.type.value,
    flight: form.flight.value,
    pickup: form.pickup.value,
    dropoff: form.dropoff.value,
    guest: form.guest.value,
    notes: form.notes.value,
    driver_id: Number(form.driver_id.value) || null
  };
  try {
    await api('/jobs', { method: 'POST', body: JSON.stringify(body) });
    form.reset();
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    form.date.value = tomorrow;
    alert('Job created and assigned!');
    switchAdminTab('jobs');
  } catch (ex) {
    alert(ex.message);
  }
});

// Drivers
async function renderDrivers() {
  try {
    const drivers = await api('/drivers');
    const container = document.getElementById('drivers-list');
    if (!drivers.length) {
      container.innerHTML = `<p class="text-center text-gray-500 py-8">No drivers yet.</p>`;
      return;
    }
    container.innerHTML = drivers.map(d => `
      <div class="bg-white rounded-xl shadow-sm p-4 flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="font-semibold text-gray-900">${d.name}</div>
          <div class="text-sm text-gray-500">@${d.username}</div>
          ${d.phone ? `<div class="text-sm text-gray-600 mt-1">📞 ${d.phone}</div>` : ''}
          ${d.plate ? `<div class="text-sm text-gray-600">🚗 ${d.plate}${d.vehicle_model ? ' · ' + d.vehicle_model : ''}</div>` : (d.vehicle_model ? `<div class="text-sm text-gray-600">🚗 ${d.vehicle_model}</div>` : '')}
        </div>
        <button onclick="deleteDriver(${d.id})" class="text-red-500 text-sm hover:underline shrink-0">Remove</button>
      </div>
    `).join('');
  } catch (e) { console.error(e); }
}

document.getElementById('add-driver-btn').addEventListener('click', () => {
  document.getElementById('add-driver-modal').classList.remove('hidden');
});
document.getElementById('cancel-add-driver').addEventListener('click', () => {
  document.getElementById('add-driver-modal').classList.add('hidden');
  document.getElementById('add-driver-form').reset();
});

document.getElementById('add-driver-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  try {
    await api('/drivers', {
      method: 'POST',
      body: JSON.stringify({
        name: form.name.value,
        username: form.username.value,
        password: form.password.value,
        phone: form.phone.value,
        plate: form.plate.value,
        vehicle_model: form.vehicle_model.value
      })
    });
    document.getElementById('add-driver-modal').classList.add('hidden');
    form.reset();
    renderDrivers();
    populateDriverSelect();
  } catch (ex) {
    alert(ex.message);
  }
});

async function deleteDriver(id) {
  if (!confirm('Remove this driver?')) return;
  try {
    await api(`/drivers/${id}`, { method: 'DELETE' });
    renderDrivers();
    populateDriverSelect();
  } catch (e) { alert(e.message); }
}

// Edit Job
async function openEditJob(jobId) {
  try {
    const jobs = await api('/jobs?date=all');
    const job = jobs.find(j => j.id === jobId);
    if (!job) return;

    const form = document.getElementById('edit-job-form');
    form.job_id.value = job.id;
    form.booking_id.value = job.booking_id;
    form.date.value = job.date;
    form.time.value = job.time;
    form.type.value = job.type;
    form.flight.value = job.flight || '';
    form.pickup.value = job.pickup || '';
    form.dropoff.value = job.dropoff || '';
    form.guest.value = job.guest;
    form.notes.value = job.notes || '';

    const drivers = await api('/drivers');
    const select = document.getElementById('edit-driver-select');
    select.innerHTML = drivers.map(d =>
      `<option value="${d.id}" ${d.id === job.driver_id ? 'selected' : ''}>${d.name} (${d.username})</option>`
    ).join('');

    document.getElementById('edit-job-modal').classList.remove('hidden');
  } catch (e) { alert(e.message); }
}

document.getElementById('cancel-edit-job').addEventListener('click', () => {
  document.getElementById('edit-job-modal').classList.add('hidden');
});

document.getElementById('edit-job-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const jobId = form.job_id.value;
  const body = {
    booking_id: form.booking_id.value,
    date: form.date.value,
    time: form.time.value,
    type: form.type.value,
    flight: form.flight.value,
    pickup: form.pickup.value,
    dropoff: form.dropoff.value,
    guest: form.guest.value,
    notes: form.notes.value,
    driver_id: Number(form.driver_id.value) || null
  };
  try {
    await api(`/jobs/${jobId}`, { method: 'PUT', body: JSON.stringify(body) });
    document.getElementById('edit-job-modal').classList.add('hidden');
    renderAdminJobs();
    alert('Job updated!');
  } catch (ex) { alert(ex.message); }
});

// Original Card
async function openOriginalCard(jobId) {
  try {
    const jobs = await api('/jobs?date=all');
    const job = jobs.find(j => j.id === jobId);
    if (!job) return;

    let text = `Booking ID: ${job.booking_id}\n`;
    text += `${formatDate(job.date)} ${job.time}\n\n`;
    if (job.type === 'Arrival') {
      text += `Arrival (${job.flight || ''})\n`;
      if (job.dropoff) text += `Drop off: ${job.dropoff}\n`;
    } else if (job.type === 'Departure') {
      text += `Departure (${job.flight || ''})\n`;
      if (job.pickup) text += `Pick up: ${job.pickup}\n`;
    } else {
      text += `${job.type}${job.flight ? ' (' + job.flight + ')' : ''}\n`;
      if (job.pickup) text += `Pick up: ${job.pickup}\n`;
      if (job.dropoff) text += `Drop off: ${job.dropoff}\n`;
    }
    text += `Guest: ${job.guest}`;
    if (job.notes) text += `\n\nNotes: ${job.notes}`;
    text += `\n\nDriver: ${job.driver_name || 'Unassigned'}`;

    document.getElementById('original-card-content').textContent = text;
    document.getElementById('original-card-modal').classList.remove('hidden');
    window._lastCardText = text;
  } catch (e) { alert(e.message); }
}

document.getElementById('close-original-card').addEventListener('click', () => {
  document.getElementById('original-card-modal').classList.add('hidden');
});
document.getElementById('close-original-card-2').addEventListener('click', () => {
  document.getElementById('original-card-modal').classList.add('hidden');
});
document.getElementById('copy-card-btn').addEventListener('click', () => {
  navigator.clipboard.writeText(window._lastCardText || '').then(() => {
    const btn = document.getElementById('copy-card-btn');
    btn.textContent = 'Copied!';
    setTimeout(() => btn.textContent = 'Copy to Clipboard', 1500);
  });
});

// Driver view - combined calendar style
async function renderDriverCombined() {
  const filter = document.getElementById('driver-filter-date').value;
  try {
    const [jobs, schedules] = await Promise.all([
      api('/jobs?date=' + filter),
      api('/schedules')
    ]);

    // Filter schedules by date if needed
    let filteredSchedules = schedules;
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    if (filter === 'today') filteredSchedules = schedules.filter(s => s.date === today);
    if (filter === 'tomorrow') filteredSchedules = schedules.filter(s => s.date === tomorrow);

    // Combine and group by date
    const items = [
      ...jobs.map(j => ({ ...j, kind: 'job', sortTime: j.time || '00:00' })),
      ...filteredSchedules.map(s => ({ ...s, kind: 'schedule', sortTime: s.time || '00:00' }))
    ];

    items.sort((a, b) => (a.date + a.sortTime).localeCompare(b.date + b.sortTime));

    const byDate = {};
    for (const item of items) {
      if (!byDate[item.date]) byDate[item.date] = [];
      byDate[item.date].push(item);
    }

    const container = document.getElementById('driver-combined-list');
    const empty = document.getElementById('driver-empty');

    if (items.length === 0) {
      container.innerHTML = '';
      empty.classList.remove('hidden');
      return;
    }
    empty.classList.add('hidden');

    const sortedDates = Object.keys(byDate).sort();
    // Find the next date that has items (today or future)
    const nextDate = sortedDates.find(d => d >= today) || sortedDates[0];

    container.innerHTML = sortedDates.map(date => {
      const dayItems = byDate[date];
      const dateLabel = formatDate(date);
      const id = 'day-' + date.replace(/-/g, '');
      const isOpen = date === nextDate;
      return `
        <div>
          <button onclick="toggleDay('${id}')" class="w-full flex items-center justify-between text-left mb-2 px-1 py-2 rounded-lg hover:bg-gray-100">
            <span class="text-lg font-bold text-brand-800">${dateLabel}</span>
            <svg id="${id}-icon" class="w-5 h-5 text-gray-500 transform transition-transform" style="${isOpen ? '' : 'transform:rotate(-90deg)'}" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
          </button>
          <div id="${id}" class="space-y-3 ${isOpen ? '' : 'hidden'}">
            ${dayItems.map(item => item.kind === 'job' ? jobCardHTML(item, false) : scheduleCardHTML(item)).join('')}
          </div>
        </div>`;
    }).join('');
  } catch (e) { console.error(e); }
}

function toggleDay(id) {
  const el = document.getElementById(id);
  const icon = document.getElementById(id + '-icon');
  if (!el) return;
  const hidden = el.classList.toggle('hidden');
  if (icon) icon.style.transform = hidden ? 'rotate(-90deg)' : '';
}

function linkifyScheduleText(text) {
  if (!text) return '';

  let html = text
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>');

  // Flight numbers
  html = html.replace(/\b([A-Z]{2}\s?-?\s?\d{2,4})\b/gi, (m) => {
    const clean = m.replace(/[\s-]/g, '').toUpperCase();
    return `<a href="https://www.google.com/search?q=${encodeURIComponent(clean + ' flight status')}" target="_blank" rel="noopener" class="text-blue-600 underline">${m}</a>`;
  });

  // Known places / addresses
  const places = [
    'Raffles Singapore Hotel',
    'Raffles Hotel',
    'Singapore Changi Airport',
    'Changi Airport',
    'Harbour Front Cruise Centre',
    'Harbourfront Cruise Centre',
    'Harbour Front Cruise Center',
    'Fullerton Bay Hotel',
    'M Hotel',
    'Marina Bay Cruise Centre'
  ];
  for (const place of places) {
    const re = new RegExp(place.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    html = html.replace(re, (m) => {
      return `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m)}" target="_blank" rel="noopener" class="text-blue-600 underline">${m}</a>`;
    });
  }

  // Generic address after labels
  html = html.replace(/(Pick-up|Pickup|Drop-off|Dropoff|Destination|Address)\s*[:\-]?\s*([^<\n,]{6,80})/gi, (full, label, addr) => {
    const clean = addr.trim();
    if (clean.length < 6) return full;
    const link = `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}" target="_blank" rel="noopener" class="text-blue-600 underline">${clean}</a>`;
    return label + ': ' + link;
  });

  // Postal codes
  html = html.replace(/\b(S\(?\d{6}\)?)\b/g, (m) => {
    return `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m)}" target="_blank" rel="noopener" class="text-blue-600 underline">${m}</a>`;
  });

  return html;
}

function scheduleCardHTML(s) {
  // Try to extract structured fields from notes
  let pickup = '', dropoff = '', guest = '', flight = '', amount = '', paid = '', original = s.notes || '';
  if (s.notes && s.notes.includes('—— Extracted ——')) {
    const [extracted, orig] = s.notes.split('—— Original ——');
    original = (orig || '').trim();
    const lines = extracted.split('\n');
    lines.forEach(l => {
      if (l.includes('Pick up:')) pickup = l.replace(/.*Pick up:\s*/, '').trim();
      if (l.includes('Drop off:')) dropoff = l.replace(/.*Drop off:\s*/, '').trim();
      if (l.includes('Guest:')) guest = l.replace(/.*Guest:\s*/, '').trim();
      if (l.includes('Flight:')) flight = l.replace(/.*Flight:\s*/, '').trim();
      if (l.includes('Amount:')) amount = l.replace(/.*Amount:\s*/, '').trim();
      if (l.includes('Payment:')) paid = l.replace(/.*Payment:\s*/, '').trim();
    });
  }

  const flightLink = flight 
    ? `<a href="https://www.google.com/search?q=${encodeURIComponent(flight + ' flight status')}" target="_blank" rel="noopener" class="text-blue-600 underline">${flight}</a>`
    : '';

  return `
    <div class="job-card bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      <div class="bg-blue-600 text-white px-4 py-3 flex items-center justify-between">
        <div class="font-bold tracking-wide">${s.title}</div>
        <span class="text-xs bg-white/20 px-2 py-0.5 rounded-full">Personal</span>
      </div>
      <div class="p-4 space-y-2.5">
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-gray-400 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
          <div>
            <div class="font-semibold text-gray-900">${formatDate(s.date)} · ${s.time || 'All day'}</div>
            ${flightLink ? `<div class="text-sm text-brand-700 font-medium">Flight (${flightLink})</div>` : ''}
          </div>
        </div>
        ${pickup ? `
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-green-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          <div>
            <div class="text-xs text-gray-500 uppercase tracking-wide">Pick up</div>
            <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pickup)}" target="_blank" rel="noopener" class="text-blue-600 hover:underline font-medium">${pickup}</a>
          </div>
        </div>` : ''}
        ${dropoff ? `
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-red-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
          <div>
            <div class="text-xs text-gray-500 uppercase tracking-wide">Drop off</div>
            <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dropoff)}" target="_blank" rel="noopener" class="text-blue-600 hover:underline font-medium">${dropoff}</a>
          </div>
        </div>` : ''}
        ${guest ? `
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-gray-400 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
          <div>
            <div class="text-xs text-gray-500 uppercase tracking-wide">Guest</div>
            <div class="text-gray-900 font-medium">${guest}</div>
          </div>
        </div>` : ''}
        ${amount ? `
        <div class="flex items-start gap-2">
          <svg class="w-5 h-5 text-green-600 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <div>
            <div class="text-xs text-gray-500 uppercase tracking-wide">Amount</div>
            <div class="text-gray-900 font-semibold">${amount} ${paid ? `<span class="ml-2 text-xs px-2 py-0.5 rounded-full ${paid.toLowerCase() === 'paid' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}">${paid}</span>` : ''}</div>
          </div>
        </div>` : ''}
        ${original ? `<div class="pt-2 border-t border-gray-100 text-sm text-gray-600 whitespace-pre-line">${linkifyScheduleText(original)}</div>` : ''}
        <div class="mt-3 flex gap-3">
          <button onclick="reextractSchedule(${s.id})" class="text-green-600 text-xs hover:underline">Re-extract</button>
          <button onclick="editSchedule(${s.id})" class="text-blue-600 text-xs hover:underline">Edit</button>
          <button onclick="deleteSchedule(${s.id})" class="text-red-500 text-xs hover:underline">Remove</button>
        </div>
      </div>
    </div>`;
}

document.getElementById('driver-filter-date').addEventListener('change', renderDriverCombined);

// Parse schedule text for driver — improved recognition
function parseScheduleText(text) {
  const result = { title: 'Personal Schedule', date: '', time: '', notes: '' };
  const clean = text.replace(/\*/g, '').trim();

  // Booking / Job ID
  let m = clean.match(/\b([A-Z]{2,5}\d{4,10})\b/);
  const jobId = clean.match(/Job\s*ID\s*[:\-]\s*(\S+)/i);
  if (m) result.title = m[1];
  else if (jobId) result.title = 'Job ' + jobId[1];

  // Date
  m = clean.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) {
    result.date = `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  } else {
    m = clean.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[,\s]+(\d{4})/i);
    if (m) {
      const months = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
      result.date = `${m[3]}-${String(months[m[2].toLowerCase().slice(0,3)]).padStart(2,'0')}-${m[1].padStart(2,'0')}`;
    } else {
      // No year → use current year (e.g. "31 Dec")
      m = clean.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*/i);
      if (m) {
        const months = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
        const year = new Date().getFullYear();
        result.date = `${year}-${String(months[m[2].toLowerCase().slice(0,3)]).padStart(2,'0')}-${m[1].padStart(2,'0')}`;
      }
    }
  }

  // Time
  m = clean.match(/\b(\d{1,2}):(\d{2})\s*(AM|PM)?\b/i);
  if (m) {
    let h = parseInt(m[1], 10);
    const ampm = (m[3] || '').toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    result.time = `${String(h).padStart(2,'0')}:${m[2]}`;
  } else {
    m = clean.match(/\b(\d{3,4})HR\b/i);
    if (m) {
      const t = m[1].padStart(4, '0');
      result.time = t.slice(0,2) + ':' + t.slice(2);
    }
  }

  // Structured notes
  const parts = [];
  const pickup = clean.match(/(?:Pick-?up|Pickup|From)\s*[:\-]?\s*([^\n]+)/i);
  const dropoff = clean.match(/(?:Drop-?off|Dropoff|Destination|To)\s*[:\-]?\s*([^\n]+)/i);
  const guest = clean.match(/(?:Pax|Guest|Name|Passenger)\s*[:\-]?\s*([^\n]+)/i);
  const flight = clean.match(/(?:Flight)\s*[:\-]?\s*([A-Z0-9\- ]+)/i) || clean.match(/\b([A-Z]{2}\d{2,4})\b/);

  if (pickup) parts.push('📍 Pick up: ' + pickup[1].trim());
  if (dropoff) parts.push('🏁 Drop off: ' + dropoff[1].trim());
  if (guest) parts.push('👤 Guest: ' + guest[1].trim());
  if (flight) parts.push('✈️ Flight: ' + (flight[1] || flight[0]).trim());

  if (parts.length) {
    result.notes = '—— Extracted ——\n' + parts.join('\n') + '\n\n—— Original ——\n' + clean;
  } else {
    result.notes = clean;
  }
  return result;
}

document.getElementById('parse-schedule-btn').addEventListener('click', async () => {
  const text = document.getElementById('paste-schedule-text').value.trim();
  if (!text) { alert('Paste some text first'); return; }
  const parsed = parseScheduleText(text);
  if (!parsed.date) { alert('Could not find a date. Try formats like "31 Dec", "29/12/2026" or "31 Dec 2026"'); return; }

  try {
    await api('/schedules', {
      method: 'POST',
      body: JSON.stringify({
        title: parsed.title || 'Personal',
        date: parsed.date,
        time: parsed.time || '',
        notes: parsed.notes || ''
      })
    });
    document.getElementById('paste-schedule-text').value = '';
    renderDriverCombined();
    alert('Schedule added!');
  } catch (e) { alert(e.message); }
});

async function reextractSchedule(id) {
  try {
    const items = await api('/schedules');
    const s = items.find(x => x.id === id);
    if (!s) return;
    // Use original notes if present, otherwise the full notes
    const original = s.notes.includes('—— Original ——') 
      ? s.notes.split('—— Original ——')[1].trim() 
      : s.notes;
    const parsed = parseScheduleText(original);
    await api(`/schedules/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: parsed.title || s.title,
        date: parsed.date || s.date,
        time: parsed.time || s.time,
        notes: parsed.notes
      })
    });
    renderDriverCombined();
    alert('Re-extracted!');
  } catch (e) { alert(e.message); }
}

async function editSchedule(id) {
  try {
    const items = await api('/schedules');
    const s = items.find(x => x.id === id);
    if (!s) return;
    document.getElementById('edit-schedule-id').value = s.id;
    document.getElementById('edit-schedule-title').value = s.title || '';
    document.getElementById('edit-schedule-date').value = s.date || '';
    document.getElementById('edit-schedule-time').value = s.time || '';
    document.getElementById('edit-schedule-notes').value = s.notes || '';

    // Extract current pickup/dropoff/amount/paid for the form
    let pickup = '', dropoff = '', amount = '', paid = '';
    if (s.notes && s.notes.includes('—— Extracted ——')) {
      const extracted = s.notes.split('—— Original ——')[0];
      const p = extracted.match(/Pick up:\s*([^\n]+)/);
      const d = extracted.match(/Drop off:\s*([^\n]+)/);
      const a = extracted.match(/Amount:\s*\$?\s*([^\n]+)/);
      const pd = extracted.match(/Payment:\s*([^\n]+)/);
      if (p) pickup = p[1].trim();
      if (d) dropoff = d[1].trim();
      if (a) amount = a[1].trim();
      if (pd) paid = pd[1].trim().toLowerCase().includes('paid') && !pd[1].toLowerCase().includes('not') ? 'paid' : 'notpaid';
    }
    document.getElementById('edit-schedule-pickup').value = pickup;
    document.getElementById('edit-schedule-dropoff').value = dropoff;
    document.getElementById('edit-schedule-amount').value = amount;
    document.getElementById('edit-schedule-paid').value = paid;

    document.getElementById('edit-schedule-modal').classList.remove('hidden');
  } catch (e) { alert(e.message); }
}

document.getElementById('cancel-edit-schedule').addEventListener('click', () => {
  document.getElementById('edit-schedule-modal').classList.add('hidden');
});

document.getElementById('save-edit-schedule').addEventListener('click', async () => {
  const id = document.getElementById('edit-schedule-id').value;
  const title = document.getElementById('edit-schedule-title').value.trim();
  const date = document.getElementById('edit-schedule-date').value;
  const time = document.getElementById('edit-schedule-time').value;
  let notes = document.getElementById('edit-schedule-notes').value.trim();
  const pickup = document.getElementById('edit-schedule-pickup').value.trim();
  const dropoff = document.getElementById('edit-schedule-dropoff').value.trim();
  const amount = document.getElementById('edit-schedule-amount').value.trim();
  const paid = document.getElementById('edit-schedule-paid').value;

  if (!title || !date) { alert('Title and date required'); return; }

  // Rebuild notes with updated pickup/dropoff/amount/paid
  let original = notes;
  if (notes.includes('—— Original ——')) {
    original = notes.split('—— Original ——')[1].trim();
  }
  const parts = [];
  if (pickup) parts.push('📍 Pick up: ' + pickup);
  if (dropoff) parts.push('🏁 Drop off: ' + dropoff);
  if (amount) parts.push('💰 Amount: $' + amount);
  if (paid) parts.push('💳 Payment: ' + (paid === 'paid' ? 'Paid' : 'Not Paid'));
  // Keep guest/flight if they existed
  const oldExtracted = notes.includes('—— Extracted ——') ? notes.split('—— Original ——')[0] : '';
  const guest = (oldExtracted.match(/Guest:\s*([^\n]+)/) || [])[1];
  const flight = (oldExtracted.match(/Flight:\s*([^\n]+)/) || [])[1];
  if (guest) parts.push('👤 Guest: ' + guest.trim());
  if (flight) parts.push('✈️ Flight: ' + flight.trim());

  if (parts.length) {
    notes = '—— Extracted ——\n' + parts.join('\n') + '\n\n—— Original ——\n' + original;
  }

  try {
    await api(`/schedules/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ title, date, time, notes })
    });
    document.getElementById('edit-schedule-modal').classList.add('hidden');
    renderDriverCombined();
  } catch (e) { alert(e.message); }
});

async function deleteSchedule(id) {
  if (!confirm('Remove this schedule item?')) return;
  try {
    await api(`/schedules/${id}`, { method: 'DELETE' });
    renderDriverCombined();
  } catch (e) { alert(e.message); }
}

// Global
async function copyJobCard(jobId) {
  try {
    const jobs = await api('/jobs?date=all');
    const job = jobs.find(j => j.id === jobId);
    if (!job) return;

    let text = `Booking ID: ${job.booking_id}\n`;
    text += `${formatDate(job.date)} ${job.time}\n\n`;
    if (job.type === 'Arrival') {
      text += `Arrival (${job.flight || ''})\n`;
      if (job.dropoff) text += `Drop off: ${job.dropoff}\n`;
    } else if (job.type === 'Departure') {
      text += `Departure (${job.flight || ''})\n`;
      if (job.pickup) text += `Pick up: ${job.pickup}\n`;
    } else {
      text += `${job.type}${job.flight ? ' (' + job.flight + ')' : ''}\n`;
      if (job.pickup) text += `Pick up: ${job.pickup}\n`;
      if (job.dropoff) text += `Drop off: ${job.dropoff}\n`;
    }
    text += `Guest: ${job.guest}`;
    if (job.notes) text += `\n\nNotes: ${job.notes}`;

    await navigator.clipboard.writeText(text);
    alert('Job card copied! You can paste it into WhatsApp.');
  } catch (e) {
    alert('Could not copy. Try again.');
  }
}

async function deleteJob(jobId) {
  if (!confirm('Delete this job permanently?')) return;
  try {
    await api(`/jobs/${jobId}`, { method: 'DELETE' });
    renderAdminJobs();
  } catch (e) { alert(e.message); }
}

window.updateStatus = updateStatus;
window.adminChangeStatus = adminChangeStatus;
window.deleteDriver = deleteDriver;
window.openEditJob = openEditJob;
window.openOriginalCard = openOriginalCard;
window.deleteJob = deleteJob;
window.deleteSchedule = deleteSchedule;
window.editSchedule = editSchedule;
window.reextractSchedule = reextractSchedule;
window.copyJobCard = copyJobCard;
window.toggleDay = toggleDay;

// Init - check if already logged in
(async function init() {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const dateInput = document.querySelector('#create-job-form input[name="date"]');
  if (dateInput) dateInput.value = tomorrow;

  try {
    const user = await api('/me');
    currentUser = user;
    showApp(user);
  } catch (_) {
    // not logged in
  }
})();
