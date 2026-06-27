require('dotenv').config();
const express = require('express');
const path = require('path');
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

let mongoReady = false;

mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/cipher', {
  serverSelectionTimeoutMS: 2000
}).catch((err) => {
  console.warn('MongoDB unavailable, using fallback in-memory data:', err.message);
});

mongoose.connection.on('open', async () => {
  mongoReady = true;
  console.log('MongoDB connected');
  await seedDatabase();
});

mongoose.connection.on('error', () => {
  mongoReady = false;
});

// Middleware to serve static files from /public and parse incoming JSON strings
app.use(express.json());
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});
app.get('/login', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});
app.get('/login.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'login.html'));
});
app.get('/index.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.use(express.static(path.join(__dirname, 'public')));

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ success: false, error: 'Invalid JSON payload.' });
  }
  next(err);
});

const userSchema = new mongoose.Schema({
  studentId: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  password: { type: String, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['student', 'staff', 'admin'], default: 'student' }
}, { timestamps: true });

const staffSchema = new mongoose.Schema({
  staffId: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['staff'], default: 'staff' },
  department: { type: String, trim: true },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const adminSchema = new mongoose.Schema({
  adminId: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['admin'], default: 'admin' },
  permissions: { type: [String], default: ['full_access'] },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const systemConfigSchema = new mongoose.Schema({
  examModeActive: { type: Boolean, default: true },
  maintenanceMode: { type: Boolean, default: false },
  maxReservationHours: { type: Number, default: 2 }
}, { timestamps: true });

const examPeriodSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const resourceSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, trim: true },
  title: { type: String, required: true, trim: true },
  category: { type: String, enum: ['Book', 'Device', 'Study Room', 'Books', 'Devices', 'Study room'], required: true },
  status: { type: String, enum: ['Available', 'Booked', 'Waitlist', 'Maintenance'], default: 'Available' },
  author: { type: String, trim: true },
  isbn: { type: String, trim: true },
  seats: { type: Number },
  specs: { type: String, trim: true },
  location: { type: String, trim: true },
  checkedOutBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

const bookingSchema = new mongoose.Schema({
  resourceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource' },
  resourceKey: { type: String, trim: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  studentName: { type: String, required: true, trim: true },
  studentId: { type: String, required: true, trim: true },
  date: { type: String, required: true },
  timeSlot: { type: String, trim: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true }
}, { timestamps: true });

const waitlistSchema = new mongoose.Schema({
  resourceId: { type: String, required: true, trim: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  name: { type: String, required: true, trim: true },
  type: { type: String, default: 'Standard' },
  priorityScore: { type: Number, default: 0 }
}, { timestamps: true });

const activitySchema = new mongoose.Schema({
  description: { type: String, required: true, trim: true },
  timestamp: { type: Date, default: Date.now }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
const Staff = mongoose.model('Staff', staffSchema);
const Admin = mongoose.model('Admin', adminSchema);
const SystemConfig = mongoose.model('SystemConfig', systemConfigSchema);
const ExamPeriod = mongoose.model('ExamPeriod', examPeriodSchema);
const Resource = mongoose.model('Resource', resourceSchema);
const Booking = mongoose.model('Booking', bookingSchema);
const Waitlist = mongoose.model('Waitlist', waitlistSchema);
const ActivityLog = mongoose.model('ActivityLog', activitySchema, 'ActivityLog');

// ── IN-MEMORY DATA STORE ──
let examModeActive = true;
let maintenanceModeEnabled = false;
let maxReservationHours = 2;
let activeNotifications = [];
let resources = [
  { id: 'A1', title: 'Study Room A1', category: 'Study Room', status: 'Available', seats: 4, location: 'Ground floor · Whiteboard' },
  { id: 'B3', title: 'Study Room B3', category: 'Study Room', status: 'Booked', seats: 6, location: 'Level 2 · AV equipped' },
  { id: 'laptop007', title: 'Dell XPS 15 #007', category: 'Device', status: 'Available', specs: 'Laptop', location: 'Level 1 desk' },
  { id: 'C2', title: 'Study Room C2', category: 'Study Room', status: 'Available', seats: 2, location: 'Quiet zone' },
  { id: 'iMac012', title: 'iMac workstation #012', category: 'Device', status: 'Maintenance', specs: 'iMac', location: 'Level 3' },
  { id: 'BOOK001', title: 'The Pragmatic Programmer', category: 'Book', status: 'Available', author: 'Andrew Hunt', isbn: '9780201616224', location: 'Learning Commons' }
];
let bookings = [];
let fallbackUsers = [
  {
    studentId: 'S1001',
    name: 'Anika Jayasinghe',
    email: 'anika@student.edu',
    passwordHash: bcrypt.hashSync('Library2026!', 10),
    role: 'student'
  }
];

let fallbackStaffUsers = [
  {
    staffId: 'STF1001',
    name: 'Mina Silva',
    email: 'mina@library.edu',
    passwordHash: bcrypt.hashSync('Staff2026!', 10),
    role: 'staff',
    department: 'Circulation'
  }
];

let fallbackAdminUsers = [
  {
    adminId: 'ADM1001',
    name: 'Devon Carter',
    email: 'devon@cipher.edu',
    passwordHash: bcrypt.hashSync('Admin2026!', 10),
    role: 'admin',
    permissions: ['full_access']
  }
];

let waitlists = {
  'laptop007': [
    { rank: 1, name: 'Nimasha Silva', type: 'Exam priority', time: '11:02', score: 82 },
    { rank: 2, name: 'Tharindu Karunaratne', type: 'Standard', time: '11:15', score: 64 },
    { rank: 3, name: 'Anika Jayasinghe', type: 'Standard', time: '11:28', score: 51 }
  ]
};

async function ensureSystemConfig() {
  if (!mongoReady) {
    return { examModeActive, maintenanceMode: maintenanceModeEnabled, maxReservationHours };
  }

  let config = await SystemConfig.findOne();
  if (!config) {
    config = await SystemConfig.create({ examModeActive, maintenanceMode: maintenanceModeEnabled, maxReservationHours });
  }

  const now = new Date();
  const activeExamPeriod = await ExamPeriod.findOne({
    isActive: true,
    startDate: { $lte: now },
    endDate: { $gte: now }
  }).sort({ startDate: 1 });

  if (activeExamPeriod) {
    examModeActive = true;
    maintenanceModeEnabled = Boolean(config?.maintenanceMode);
    maxReservationHours = Number(config?.maxReservationHours || maxReservationHours);
    await SystemConfig.findOneAndUpdate({}, { examModeActive: true }, { new: true, upsert: true, setDefaultsOnInsert: true });
    return { examModeActive: true, maintenanceMode: maintenanceModeEnabled, maxReservationHours };
  }

  examModeActive = Boolean(config?.examModeActive);
  maintenanceModeEnabled = Boolean(config?.maintenanceMode);
  maxReservationHours = Number(config?.maxReservationHours || maxReservationHours);
  return { examModeActive, maintenanceMode: maintenanceModeEnabled, maxReservationHours };
}

async function getSystemConfigState() {
  const config = await ensureSystemConfig();
  return {
    examModeActive: Boolean(config?.examModeActive),
    maintenanceMode: Boolean(config?.maintenanceMode),
    maxReservationHours: Number(config?.maxReservationHours || maxReservationHours)
  };
}

async function setSystemConfigState(nextValue) {
  if (!mongoReady) {
    examModeActive = Boolean(nextValue);
    return { examModeActive, maintenanceMode: maintenanceModeEnabled, maxReservationHours };
  }

  const config = await SystemConfig.findOneAndUpdate(
    {},
    { examModeActive: Boolean(nextValue) },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  examModeActive = Boolean(config?.examModeActive);
  return { examModeActive, maintenanceMode: Boolean(config?.maintenanceMode), maxReservationHours: Number(config?.maxReservationHours || maxReservationHours) };
}

async function seedDatabase() {
  try {
    const userCount = await User.countDocuments();
    if (userCount === 0) {
      const passwordHash = await bcrypt.hash('Library2026!', 10);
      await User.create({
        studentId: 'S1001',
        name: 'Anika Jayasinghe',
        email: 'anika@student.edu',
        passwordHash,
        role: 'student'
      });
      console.log('Seeded a demo student user for login testing.');
    }

    const staffCount = await Staff.countDocuments();
    if (staffCount === 0) {
      const passwordHash = await bcrypt.hash('Staff2026!', 10);
      await Staff.create({
        staffId: 'STF1001',
        name: 'Mina Silva',
        email: 'mina@library.edu',
        passwordHash,
        role: 'staff',
        department: 'Circulation'
      });
      console.log('Seeded a demo staff account for role testing.');
    }

    const adminCount = await Admin.countDocuments();
    if (adminCount === 0) {
      const passwordHash = await bcrypt.hash('Admin2026!', 10);
      await Admin.create({
        adminId: 'ADM1001',
        name: 'Devon Carter',
        email: 'devon@cipher.edu',
        passwordHash,
        role: 'admin',
        permissions: ['full_access']
      });
      console.log('Seeded a demo admin account for role testing.');
    }

    const resourceCount = await Resource.countDocuments();
    if (resourceCount === 0) {
      await Resource.insertMany([
        { id: 'laptop007', title: 'Dell XPS 15 #007', category: 'Devices', status: 'Available', specs: 'Laptop', location: 'Level 1 desk' },
        { id: 'iMac012', title: 'iMac workstation #012', category: 'Devices', status: 'Maintenance', specs: 'iMac', location: 'Level 3' },
        { id: 'A1', title: 'Study Room A1', category: 'Study room', status: 'Booked', seats: 4, location: 'Ground floor, Whiteboard' },
        { id: 'B3', title: 'Study Room B3', category: 'Study room', status: 'Booked', seats: 6, location: 'Level 2, AV equipped' },
        { id: 'C2', title: 'Study Room C2', category: 'Study room', status: 'Available', seats: 2, location: 'Quiet zone' },
        { id: 'BOOK001', title: 'The Pragmatic Programmer', category: 'Books', status: 'Available', author: 'Andrew Hunt', location: 'Learning Commons' }
      ]);
      console.log('Database seeded successfully with initial resource data.');
    } else {
      console.log('Resource data already exists; skipping seed.');
    }

    const activityCount = await ActivityLog.countDocuments();
    if (activityCount === 0) {
      await ActivityLog.insertMany([
        { description: 'Seeded initial resource catalog for the dashboard.', timestamp: new Date() },
        { description: 'Study Room A1 is ready for booking.', timestamp: new Date(Date.now() - 1000 * 60 * 5) }
      ]);
      console.log('Seeded initial activity feed entries.');
    }

    await ensureSystemConfig();
  } catch (error) {
    console.error('Database seeding failed:', error);
  }
}

let activityLog = [
  { id: 1, dotColor: 'var(--green-mid)', text: 'Room A1 booked by <strong>Anika Jayasinghe</strong> for 13:00–15:00', label: 'confirmed', time: '2 min ago' },
  { id: 2, dotColor: 'var(--red)', text: 'Conflict on Room B3 — slot overlap with <strong>Rajan Perera</strong>', label: 'rejected', time: '5 min ago' },
  { id: 3, dotColor: 'var(--amber)', text: '<strong>Nimasha Silva</strong> joined waitlist for Laptop #007', label: 'priority score 82', time: '11 min ago' },
  { id: 4, dotColor: 'var(--blue)', text: 'Staff scanned return for Room C2 — <strong>status → available</strong>', label: 'waitlist triggered', time: '18 min ago' }
];

// Helper to log state updates to the activity timeline
function logActivity(dotColor, text, label) {
  activityLog.unshift({
    id: Date.now(),
    dotColor,
    text,
    label,
    time: 'Just now'
  });
}

function normalizeRole(role) {
  const value = String(role || '').trim().toLowerCase();
  if (value === 'staff') return 'staff';
  if (value === 'admin') return 'admin';
  return 'student';
}

function buildSessionPayload(account, role) {
  const normalizedRole = normalizeRole(role);
  return {
    _id: account._id?.toString?.() || account.id || null,
    studentId: account.studentId || account.staffId || account.adminId || null,
    staffId: account.staffId || null,
    adminId: account.adminId || null,
    name: account.name,
    email: account.email,
    role: normalizedRole,
    department: account.department || null,
    permissions: account.permissions || []
  };
}

function getTodayRange() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function getFallbackStats() {
  const today = new Date();
  const todayString = today.toISOString().slice(0, 10);
  const todaysBookings = bookings.filter((booking) => booking.date === todayString);
  const activeConflicts = todaysBookings.reduce((acc, booking) => {
    const sameResource = todaysBookings.filter((entry) => entry.resourceId === booking.resourceId);
    return acc + (sameResource.length > 1 ? 1 : 0);
  }, 0);

  return {
    examModeActive,
    roomsAvailable: resources.filter((resource) => resource.category === 'Study Room' && resource.status === 'Available').length,
    activeConflicts,
    waitlistEntries: Object.values(waitlists).reduce((sum, entries) => sum + entries.length, 0),
    bookingsToday: todaysBookings.length
  };
}

function normalizeObjectId(value) {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  if (typeof value === 'string') {
    const candidate = value.trim();
    return mongoose.Types.ObjectId.isValid(candidate) ? new mongoose.Types.ObjectId(candidate) : null;
  }
  return null;
}

function parseBookingTime(value) {
  if (!value || typeof value !== 'string') return null;
  const [hoursText, minutesText] = value.trim().split(':');
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;

  const parsed = new Date('1970-01-01T00:00:00');
  parsed.setHours(hours, minutes, 0, 0);
  return parsed;
}

function calculatePriorityScore(type = 'Standard', role = 'student') {
  const baseScore = type === 'Exam priority' ? 84 : 56;
  const roleBias = role === 'staff' ? 8 : role === 'admin' ? 12 : 0;
  return Math.min(99, baseScore + roleBias + Math.floor(Math.random() * 10));
}

async function logActivityEntry(description) {
  if (!mongoReady) {
    logActivity('var(--green-mid)', description, 'logged');
    return null;
  }

  return ActivityLog.create({ description, timestamp: new Date() });
}

async function handleBookingRequest(req, res) {
  try {
    const { resourceId, date, startTime, endTime, studentName, studentId, userId } = req.body;
    const normalizedResourceId = normalizeObjectId(resourceId);
    const normalizedUserId = normalizeObjectId(userId);

    if (!resourceId) {
      return res.status(400).json({ error: 'A valid resourceId is required.' });
    }

    if (!normalizedUserId) {
      return res.status(400).json({ error: 'A valid userId is required.' });
    }

    if (!startTime || !endTime) {
      return res.status(400).json({ error: 'Missing required reservation fields.' });
    }

    const parsedStart = parseBookingTime(startTime);
    const parsedEnd = parseBookingTime(endTime);

    if (!parsedStart || !parsedEnd) {
      return res.status(400).json({ error: 'Booking times must use HH:mm format.' });
    }

    if (parsedEnd <= parsedStart) {
      return res.status(400).json({ error: 'End time must be later than the start time.' });
    }

    const configState = await getSystemConfigState();
    if (configState.examModeActive) {
      const durationMinutes = (parsedEnd - parsedStart) / (1000 * 60);
      const maxMinutes = Number(configState.maxReservationHours || 2) * 60;

      if (durationMinutes > maxMinutes) {
        return res.status(400).json({
          conflict: false,
          error: `Booking rejected. Under active Exam Season regulations, maximum reservation duration is strictly limited to ${configState.maxReservationHours} hour${configState.maxReservationHours === 1 ? '' : 's'}.`
        });
      }
    }

    if (!mongoReady) {
      const directConflict = bookings.find((booking) => {
        return booking.resourceId === resourceId &&
          booking.date === date &&
          ((startTime >= booking.startTime && startTime < booking.endTime) ||
            (endTime > booking.startTime && endTime <= booking.endTime));
      });

      if (directConflict) {
        const resourceEntry = resources.find((resource) => resource.id === resourceId || resource._id?.toString() === resourceId);
        if (resourceEntry) {
          resourceEntry.status = 'Waitlist';
        }
        const waitlistEntry = {
          resourceId: resourceId.toString(),
          userId: normalizedUserId?.toString?.() || null,
          name: studentName,
          type: 'Standard',
          priorityScore: calculatePriorityScore('Standard', 'student'),
          createdAt: new Date().toISOString()
        };
        if (!waitlists[resourceId]) waitlists[resourceId] = [];
        waitlists[resourceId].push(waitlistEntry);
        waitlists[resourceId].sort((a, b) => b.priorityScore - a.priorityScore || new Date(a.createdAt) - new Date(b.createdAt));
        logActivity('var(--amber)', `<strong>${studentName}</strong> joined the waitlist for ${resourceEntry?.title || resourceId}`, `priority score ${waitlistEntry.priorityScore}`);
        await logActivityEntry(`<strong>${studentName}</strong> joined the waitlist for ${resourceEntry?.title || resourceId}`);
        return res.json({
          conflict: true,
          waitlist: true,
          message: `Resource is already reserved by ${directConflict.studentName} (${directConflict.studentId}) from ${directConflict.startTime}–${directConflict.endTime}. Your requested slot overlaps and you were added to the waitlist.`
        });
      }

      const newBooking = { id: Date.now(), resourceId, studentName, studentId, userId: normalizedUserId.toString(), date, startTime, endTime };
      bookings.push(newBooking);
      const resourceEntry = resources.find((resource) => resource.id === resourceId || resource._id?.toString() === resourceId);
      if (resourceEntry) {
        resourceEntry.status = 'Booked';
        resourceEntry.checkedOutBy = normalizedUserId.toString();
      }

      logActivity('var(--green-mid)', `Room ${resourceId} booked by <strong>${studentName}</strong> for ${startTime}–${endTime}`, 'confirmed');
      await logActivityEntry(`Room ${resourceId} booked by ${studentName} for ${startTime}–${endTime}`);
      return res.json({ success: true, booking: newBooking });
    }

    let resourceRecord = null;
    if (normalizedResourceId) {
      resourceRecord = await Resource.findById(normalizedResourceId);
    }
    if (!resourceRecord) {
      resourceRecord = await Resource.findOne({ id: resourceId });
    }
    if (!resourceRecord) {
      return res.status(404).json({ error: 'Selected resource could not be found.' });
    }

    const overlappingBooking = await Booking.findOne({
      $or: [
        { resourceId: resourceRecord._id },
        { resourceKey: resourceRecord.id }
      ],
      date,
      startTime: { $lt: endTime },
      endTime: { $gt: startTime }
    });

    if (overlappingBooking) {
      const priorityScore = calculatePriorityScore('Standard', 'student');
      const waitlistEntry = await Waitlist.create({
        resourceId: resourceRecord.id,
        userId: normalizedUserId,
        name: studentName,
        type: 'Standard',
        priorityScore
      });
      await Resource.findByIdAndUpdate(resourceRecord._id, { status: 'Waitlist', checkedOutBy: normalizedUserId });
      await logActivityEntry(`<strong>${studentName}</strong> joined the waitlist for ${resourceRecord.title}`);
      logActivity('var(--amber)', `<strong>${studentName}</strong> joined the waitlist for ${resourceRecord.title}`, `priority score ${priorityScore}`);
      return res.json({
        conflict: true,
        waitlist: true,
        message: `Resource is already reserved by ${overlappingBooking.studentName} (${overlappingBooking.studentId}) from ${overlappingBooking.startTime}–${overlappingBooking.endTime}. Your requested slot overlaps and you were added to the waitlist.`,
        waitlistEntry
      });
    }

    const newBooking = await Booking.create({
      resourceId: resourceRecord._id,
      resourceKey: resourceRecord.id,
      userId: normalizedUserId,
      studentName,
      studentId,
      date,
      timeSlot: `${startTime}-${endTime}`,
      startTime,
      endTime
    });
    await Resource.findByIdAndUpdate(resourceRecord._id, { status: 'Booked', checkedOutBy: normalizedUserId });
    await logActivityEntry(`User booked ${resourceRecord.title}`);

    logActivity('var(--green-mid)', `Room ${resourceRecord.id} booked by <strong>${studentName}</strong> for ${startTime}–${endTime}`, 'confirmed');
    res.json({ success: true, booking: newBooking });
  } catch (error) {
    if (error?.name === 'ValidationError' || error?.name === 'CastError') {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Booking could not be created.' });
  }
}

// ── API ENDPOINTS ──
app.use((req, res, next) => {
  const forwardedRole = normalizeRole(
    req.headers['x-user-role'] ||
    req.body?.userRole ||
    req.body?.role ||
    req.query?.role ||
    req.body?.currentUser?.role
  );

  req.user = req.user || {};
  if (forwardedRole) {
    req.user.role = forwardedRole;
  }

  next();
});

app.get('/api/config', async (req, res) => {
  try {
    const hasSessionContext = Boolean(
      req.headers['x-user-id'] ||
      req.body?.userId ||
      req.query?.userId ||
      req.user?.role
    );

    if (!hasSessionContext) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const config = await getSystemConfigState();
    return res.json({ examModeActive: config.examModeActive });
  } catch (error) {
    res.status(500).json({ error: 'System config could not be loaded.' });
  }
});

app.post('/api/config/toggle', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' });
    }

    const currentConfig = await getSystemConfigState();
    const nextValue = typeof req.body?.examModeActive === 'boolean'
      ? req.body.examModeActive
      : !currentConfig.examModeActive;

    const updatedConfig = await setSystemConfigState(nextValue);
    return res.json({ examModeActive: updatedConfig.examModeActive, maintenanceMode: updatedConfig.maintenanceMode, maxReservationHours: updatedConfig.maxReservationHours });
  } catch (error) {
    res.status(500).json({ error: 'System config could not be updated.' });
  }
});

app.post('/api/config/exam-periods', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' });
    }

    const { name, startDate, endDate } = req.body || {};
    if (!name || !startDate || !endDate) {
      return res.status(400).json({ success: false, error: 'name, startDate, and endDate are required.' });
    }

    const period = await ExamPeriod.create({
      name: String(name).trim(),
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      isActive: true
    });

    await ensureSystemConfig();
    return res.json({ success: true, period });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Exam period could not be saved.' });
  }
});

app.post('/api/config/settings', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' });
    }

    const nextMaintenanceMode = typeof req.body?.maintenanceMode === 'boolean' ? req.body.maintenanceMode : maintenanceModeEnabled;
    const nextMaxReservationHours = Number(req.body?.maxReservationHours || maxReservationHours);

    maintenanceModeEnabled = Boolean(nextMaintenanceMode);
    maxReservationHours = Number.isFinite(nextMaxReservationHours) && nextMaxReservationHours > 0 ? nextMaxReservationHours : 2;

    if (!mongoReady) {
      return res.json({ success: true, maintenanceMode: maintenanceModeEnabled, maxReservationHours });
    }

    const config = await SystemConfig.findOneAndUpdate(
      {},
      { maintenanceMode: maintenanceModeEnabled, maxReservationHours },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    return res.json({ success: true, maintenanceMode: Boolean(config?.maintenanceMode), maxReservationHours: Number(config?.maxReservationHours || maxReservationHours) });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Settings could not be saved.' });
  }
});

// 1. Get Dashboard Snapshot
app.get('/api/dashboard/stats', async (req, res) => {
  try {
    if (mongoReady) {
      const { start, end } = getTodayRange();
      const todayString = new Date().toISOString().slice(0, 10);
      const [roomsAvailableResult, conflictResult, waitlistResult, bookingsTodayResult] = await Promise.all([
        Resource.aggregate([{ $match: { category: 'Study Room', status: 'Available' } }, { $count: 'count' }]),
        Booking.aggregate([
          { $match: { date: todayString } },
          { $group: { _id: '$resourceId', count: { $sum: 1 } } },
          { $match: { count: { $gt: 1 } } },
          { $count: 'count' }
        ]),
        Waitlist.aggregate([{ $match: { createdAt: { $gte: start, $lt: end } } }, { $count: 'count' }]),
        Booking.aggregate([{ $match: { date: todayString } }, { $count: 'count' }])
      ]);

      return res.json({
        examModeActive,
        roomsAvailable: roomsAvailableResult[0]?.count || 0,
        activeConflicts: conflictResult[0]?.count || 0,
        waitlistEntries: waitlistResult[0]?.count || 0,
        bookingsToday: bookingsTodayResult[0]?.count || 0
      });
    }

    return res.json(getFallbackStats());
  } catch (error) {
    res.status(500).json({ error: 'Dashboard stats failed.' });
  }
});

app.get('/api/dashboard/metrics', async (req, res) => {
  try {
    if (!mongoReady) {
      return res.json(getFallbackStats());
    }

    const todayString = new Date().toISOString().slice(0, 10);
    const [roomsAvailableResult, waitlistResult, bookingsTodayResult, allBookingsResult] = await Promise.all([
      Resource.countDocuments({ category: 'Study Room', status: 'Available' }),
      Waitlist.countDocuments(),
      Booking.countDocuments({ date: todayString }),
      Booking.find({ date: todayString })
    ]);

    const resourceCounts = {};
    allBookingsResult.forEach((booking) => {
      const key = booking.resourceKey || booking.resourceId?.toString();
      if (key) {
        resourceCounts[key] = (resourceCounts[key] || 0) + 1;
      }
    });

    const activeConflicts = Object.values(resourceCounts).filter((count) => count > 1).length;

    return res.json({
      roomsAvailable: roomsAvailableResult,
      activeConflicts,
      waitlistEntries: waitlistResult,
      bookingsToday: bookingsTodayResult
    });
  } catch (error) {
    res.status(500).json({ error: 'Dashboard metrics failed.' });
  }
});

app.get('/api/sidebar/counts', async (req, res) => {
  try {
    const requestedUserId = req.query.userId || req.headers['x-user-id'];
    const normalizedUserId = normalizeObjectId(requestedUserId);

    if (!mongoReady) {
      const userResources = resources.filter((resource) => resource.status === 'Booked' && (resource.checkedOutBy === requestedUserId || resource.checkedOutBy?.toString?.() === requestedUserId)).length;
      return res.json({
        totalResources: normalizedUserId ? userResources : 0,
        myBookings: normalizedUserId ? bookings.filter((booking) => booking.userId === requestedUserId || booking.studentId === requestedUserId).length : 0,
        waitlistEntries: normalizedUserId ? Object.values(waitlists).reduce((sum, entries) => sum + entries.filter((entry) => entry.userId === requestedUserId || entry.userId?.toString?.() === requestedUserId).length, 0) : 0
      });
    }

    const [totalResources, myBookings, waitlistEntries] = await Promise.all([
      normalizedUserId ? Resource.countDocuments({ status: 'Booked', checkedOutBy: normalizedUserId }) : 0,
      normalizedUserId ? Booking.countDocuments({ userId: normalizedUserId }) : 0,
      normalizedUserId ? Waitlist.countDocuments({ userId: normalizedUserId }) : 0
    ]);

    return res.json({
      totalResources,
      myBookings,
      waitlistEntries
    });
  } catch (error) {
    res.status(500).json({ error: 'Sidebar counts could not be loaded.' });
  }
});

// 2. Fetch Resources
app.get('/api/resources', async (req, res) => {
  try {
    const items = mongoReady ? await Resource.find({}).sort({ title: 1 }) : resources.slice().sort((a, b) => a.title.localeCompare(b.title));
    res.json(items);
  } catch (error) {
    res.status(500).json({ error: 'Resources could not be loaded.' });
  }
});

app.get('/api/resources/search', async (req, res) => {
  try {
    const query = (req.query.q || '').trim();
    if (mongoReady) {
      const filter = query
        ? {
            $or: [
              { title: { $regex: query, $options: 'i' } },
              { author: { $regex: query, $options: 'i' } },
              { category: { $regex: query, $options: 'i' } }
            ]
          }
        : {};

      const items = await Resource.find(filter).sort({ title: 1 });
      return res.json(items);
    }

    const filtered = !query
      ? resources
      : resources.filter((item) => {
          const haystack = `${item.title || ''} ${item.author || ''} ${item.category || ''}`.toLowerCase();
          return haystack.includes(query.toLowerCase());
        });

    res.json(filtered);
  } catch (error) {
    res.status(500).json({ error: 'Search failed.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = (req.body.email || '').trim().toLowerCase();
    const password = (req.body.password || '').trim();

    if (!email) {
      return res.status(400).json({ success: false, error: 'Email is required.' });
    }

    if (!password) {
      return res.status(400).json({ success: false, error: 'Password is required.' });
    }

    if (!mongoReady) {
      const student = fallbackUsers.find((entry) => entry.email.toLowerCase() === email);
      if (student) {
        const passwordMatches = student.passwordHash ? bcrypt.compareSync(password, student.passwordHash) : student.password === password;
        if (passwordMatches) {
          return res.json({ success: true, user: buildSessionPayload(student, student.role) });
        }
      }

      const staff = fallbackStaffUsers.find((entry) => entry.email.toLowerCase() === email);
      if (staff) {
        const passwordMatches = staff.passwordHash ? bcrypt.compareSync(password, staff.passwordHash) : staff.password === password;
        if (passwordMatches) {
          return res.json({ success: true, user: buildSessionPayload(staff, staff.role) });
        }
      }

      const admin = fallbackAdminUsers.find((entry) => entry.email.toLowerCase() === email);
      if (admin) {
        const passwordMatches = admin.passwordHash ? bcrypt.compareSync(password, admin.passwordHash) : admin.password === password;
        if (passwordMatches) {
          return res.json({ success: true, user: buildSessionPayload(admin, admin.role) });
        }
      }

      return res.status(401).json({ success: false, error: 'Invalid email address' });
    }

    const [student, staff, admin] = await Promise.all([
      User.findOne({ email }),
      Staff.findOne({ email }),
      Admin.findOne({ email })
    ]);

    const accountMatches = [
      { account: student, role: 'student' },
      { account: staff, role: 'staff' },
      { account: admin, role: 'admin' }
    ].find(({ account }) => account);

    if (!accountMatches) {
      return res.status(401).json({ success: false, error: 'Invalid email address' });
    }

    const { account, role } = accountMatches;
    const passwordMatches = account.passwordHash ? await bcrypt.compare(password, account.passwordHash) : account.password === password;
    if (!passwordMatches) {
      return res.status(401).json({ success: false, error: 'Incorrect password' });
    }

    return res.json({ success: true, user: buildSessionPayload(account, role) });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Login failed.' });
  }
});

// 3. Process a Reservation Request
app.post('/api/bookings', handleBookingRequest);
app.post('/api/bookings/reserve', handleBookingRequest);

// 4. Fallback Router: Join waitlist if conflict exists
app.post('/api/bookings/waitlist', async (req, res) => {
  try {
    const { resourceId, name, type, userId } = req.body;
    const normalizedUserId = normalizeObjectId(userId);

    if (!resourceId) {
      return res.status(400).json({ success: false, error: 'resourceId is required.' });
    }

    if (!mongoReady) {
      if (!waitlists[resourceId]) {
        waitlists[resourceId] = [];
      }

      const priorityScore = calculatePriorityScore(type, 'student');
      const entry = {
        resourceId,
        rank: waitlists[resourceId].length + 1,
        userId: normalizedUserId?.toString?.() || null,
        name: name || 'Anika Jayasinghe',
        type: type || 'Standard',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        priorityScore
      };

      waitlists[resourceId].push(entry);
      waitlists[resourceId].sort((a, b) => b.priorityScore - a.priorityScore || new Date(a.createdAt || 0) - new Date(b.createdAt || 0)).forEach((item, index) => item.rank = index + 1);

      logActivity('var(--amber)', `<strong>${entry.name}</strong> joined waitlist for ${resourceId}`, `priority score ${priorityScore}`);
      await logActivityEntry(`<strong>${entry.name}</strong> joined waitlist for ${resourceId}`);
      return res.json({ success: true, waitlist: waitlists[resourceId] });
    }

    const priorityScore = calculatePriorityScore(type, 'student');
    const entry = await Waitlist.create({ resourceId, userId: normalizedUserId, name: name || 'Anika Jayasinghe', type: type || 'Standard', priorityScore });
    const waitlist = await Waitlist.find({ resourceId }).sort({ priorityScore: -1, createdAt: 1 });
    waitlist.forEach((item, index) => { item.rank = index + 1; });
    logActivity('var(--amber)', `<strong>${entry.name}</strong> joined waitlist for ${resourceId}`, `priority score ${priorityScore}`);
    await logActivityEntry(`<strong>${entry.name}</strong> joined waitlist for ${resourceId}`);
    res.json({ success: true, waitlist });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Waitlist update failed.' });
  }
});

// 5. Activity Logs Feed
app.get('/api/activity', async (req, res) => {
  try {
    const shouldReturnAll = req.query.all === '1' || req.query.all === 'true' || req.query.all === 'yes';
    const requestedLimit = Number(req.query.limit || (shouldReturnAll ? 0 : 5));
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? requestedLimit : (shouldReturnAll ? 0 : 5);

    if (!mongoReady) {
      const fallback = activityLog.slice(0, limit || activityLog.length);
      return res.json(fallback);
    }

    const query = ActivityLog.find({}).sort({ timestamp: -1 });
    if (limit > 0) {
      query.limit(limit);
    }

    const entries = await query;
    res.json(entries.map((entry) => ({
      id: entry._id,
      description: entry.description,
      timestamp: entry.timestamp,
      dotColor: 'var(--green-mid)'
    })));
  } catch (error) {
    res.status(500).json({ error: 'Activity feed could not be loaded.' });
  }
});

app.get('/api/waitlist', async (req, res) => {
  try {
    const requestedResourceId = req.query.resourceId;
    const filter = requestedResourceId ? { resourceId: requestedResourceId } : {};

    if (!mongoReady) {
      const fallbackWaitlist = Object.entries(waitlists).flatMap(([resourceId, entries]) =>
        entries.map((entry) => ({ resourceId, ...entry, id: entry.id || entry._id || `${resourceId}-${entry.name}` }))
      );
      return res.json(requestedResourceId ? fallbackWaitlist.filter((entry) => entry.resourceId === requestedResourceId) : fallbackWaitlist);
    }

    const entries = await Waitlist.find(filter).sort({ priorityScore: -1, createdAt: 1 });
    res.json(entries.map((entry) => ({
      id: entry._id,
      resourceId: entry.resourceId,
      name: entry.name,
      type: entry.type,
      priorityScore: entry.priorityScore,
      score: entry.priorityScore,
      createdAt: entry.createdAt
    })));
  } catch (error) {
    res.status(500).json({ error: 'Waitlist data could not be loaded.' });
  }
});

app.put('/api/waitlist/update-score', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }

    const { id, priorityScore } = req.body || {};
    const normalizedScore = Number(priorityScore);

    if (!id) {
      return res.status(400).json({ success: false, error: 'waitlist id is required.' });
    }

    if (!Number.isFinite(normalizedScore) || normalizedScore < 0 || normalizedScore > 99) {
      return res.status(400).json({ success: false, error: 'priorityScore must be between 0 and 99.' });
    }

    if (!mongoReady) {
      let updated = false;
      Object.values(waitlists).forEach((entries) => {
        entries.forEach((entry) => {
          if (String(entry.id || entry._id || '') === String(id)) {
            entry.priorityScore = normalizedScore;
            updated = true;
          }
        });
      });

      if (!updated) {
        return res.status(404).json({ success: false, error: 'Waitlist entry not found.' });
      }

      return res.json({ success: true, priorityScore: normalizedScore });
    }

    const waitlistEntry = mongoose.isValidObjectId(id) ? await Waitlist.findById(id) : null;
    if (!waitlistEntry) {
      return res.status(404).json({ success: false, error: 'Waitlist entry not found.' });
    }

    waitlistEntry.priorityScore = normalizedScore;
    await waitlistEntry.save();
    return res.json({ success: true, priorityScore: normalizedScore });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Priority score could not be updated.' });
  }
});

app.post('/api/waitlist/clear', async (req, res) => {
  try {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' });
    }

    if (!mongoReady) {
      Object.keys(waitlists).forEach((key) => {
        waitlists[key] = [];
      });
      return res.json({ success: true, cleared: true });
    }

    await Waitlist.deleteMany({});
    return res.json({ success: true, cleared: true });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Waitlists could not be cleared.' });
  }
});

app.get('/api/activity-log', async (req, res) => {
  try {
    if (!mongoReady) {
      return res.json(activityLog.slice(0, 5));
    }

    const entries = await ActivityLog.find({}).sort({ timestamp: -1 }).limit(5);
    res.json(entries.map((entry) => ({
      id: entry._id,
      description: entry.description,
      timestamp: entry.timestamp,
      dotColor: 'var(--green-mid)'
    })));
  } catch (error) {
    res.status(500).json({ error: 'Activity feed could not be loaded.' });
  }
});

// 6. Barcode Reader & Logistics Verification Engine (Staff Checkouts & Returns)
app.post('/api/staff/notify-overdue', async (req, res) => {
  try {
    const { resourceId, userId, urgency } = req.body || {};

    if (!resourceId || !userId || !urgency) {
      return res.status(400).json({ success: false, error: 'resourceId, userId, and urgency are required.' });
    }

    activeNotifications.push({
      userId,
      resourceId,
      urgency,
      timestamp: new Date()
    });

    console.log(`[ALERT DISPATCHED] Level: ${urgency} sent to user: ${userId} for resource: ${resourceId}`);
    return res.json({ success: true, message: 'Alert dispatched successfully.', resourceId, userId, urgency });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Alert dispatch failed.' });
  }
});

app.get('/api/users/notifications', async (req, res) => {
  try {
    const userId = String(req.query.userId || '').trim();

    if (!userId) {
      return res.status(400).json({ success: false, error: 'userId is required.' });
    }

    const pendingNotifications = activeNotifications.filter((notification) => String(notification.userId) === userId);
    activeNotifications = activeNotifications.filter((notification) => String(notification.userId) !== userId);
    return res.json(pendingNotifications);
  } catch (error) {
    res.status(500).json({ success: false, error: 'Notifications could not be loaded.' });
  }
});

app.post('/api/staff/scan', async (req, res) => {
  try {
    const { barcode, action } = req.body;

    if (!mongoReady) {
      const targetResource = resources.find((resource) => resource.id === barcode);
      if (!targetResource) {
        return res.status(404).json({ success: false, error: 'Resource barcode not recognized by system core.' });
      }

      if (action === 'return') {
        targetResource.status = 'Available';
        logActivity('var(--blue)', `Staff scanned return for ${targetResource.title} — status → available`, 'waitlist triggered');
        return res.json({ success: true, message: `${targetResource.title} checked in successfully.` });
      } else if (action === 'checkout') {
        targetResource.status = 'Booked';
        logActivity('var(--green-mid)', `Staff scanned checkout for ${targetResource.title}`, 'in-use');
        return res.json({ success: true, message: `${targetResource.title} deployed to user.` });
      }

      return res.status(400).json({ error: 'Invalid workflow operation specified.' });
    }

    const targetResource = await Resource.findOne({ id: barcode });
    if (!targetResource) {
      return res.status(404).json({ success: false, error: 'Resource barcode not recognized by system core.' });
    }

    if (action === 'return') {
      targetResource.status = 'Available';
      await targetResource.save();
      logActivity('var(--blue)', `Staff scanned return for ${targetResource.title} — status → available`, 'waitlist triggered');
      return res.json({ success: true, message: `${targetResource.title} checked in successfully.` });
    } else if (action === 'checkout') {
      targetResource.status = 'Booked';
      await targetResource.save();
      logActivity('var(--green-mid)', `Staff scanned checkout for ${targetResource.title}`, 'in-use');
      return res.json({ success: true, message: `${targetResource.title} deployed to user.` });
    }

    res.status(400).json({ error: 'Invalid workflow operation specified.' });
  } catch (error) {
    res.status(500).json({ error: 'Staff scan could not be processed.' });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 CIPHER 2.0 functional engine active on port http://localhost:${PORT}`);
});