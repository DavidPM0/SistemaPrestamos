require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();

// Middlewares
app.use(cors());
app.use(express.json());

// Main Route Testing
app.get('/api', (req, res) => {
  res.json({ message: 'Welcome to the Backend API' });
});

// Import Routes
const authRoutes = require('./src/routes/auth.routes');
const clientRoutes = require('./src/routes/client.routes');
const loanRoutes = require('./src/routes/loan.routes');
const paymentRoutes = require('./src/routes/payment.routes');
const reportRoutes = require('./src/routes/report.routes');

// Use Routes
app.use('/api/auth', authRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/reports', reportRoutes);

const PORT = process.env.PORT || 5000;

// Reuse the shared prisma instance
const prisma = require('./src/prisma');
const bcrypt = require('bcryptjs');
const { startLoanAutomationJob } = require('./src/jobs/loan-automation.job');
const { runLoanAutomation } = require('./src/services/loan-finance.service');

const isProduction = process.env.NODE_ENV === 'production';

const parseBooleanEnv = (value, fallback) => {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

const autoSeedAdmin = parseBooleanEnv(process.env.AUTO_SEED_ADMIN, !isProduction);
const adminSeedEmail = process.env.ADMIN_SEED_EMAIL || (!isProduction ? 'admin@prueba.com' : '');
const adminSeedPassword = process.env.ADMIN_SEED_PASSWORD || (!isProduction ? 'admin123' : '');
const adminSeedName = process.env.ADMIN_SEED_NAME || 'Administrador Experto';

const ensureAdminUser = async () => {
  if (!autoSeedAdmin) {
    console.log('INFO: AUTO_SEED_ADMIN disabled. Skipping admin bootstrap user.');
    return;
  }

  if (!adminSeedEmail || !adminSeedPassword) {
    console.log('WARNING: Missing ADMIN_SEED_EMAIL or ADMIN_SEED_PASSWORD. Skipping admin bootstrap user.');
    return;
  }

  const adminExists = await prisma.user.findUnique({ where: { email: adminSeedEmail } });
  if (adminExists) {
    console.log(`✅ Admin user already exists: ${adminSeedEmail}`);
    return;
  }

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(adminSeedPassword, salt);
  await prisma.user.create({
    data: {
      email: adminSeedEmail,
      name: adminSeedName,
      password: hashedPassword,
      role: 'ADMIN',
    },
  });

  if (isProduction) {
    console.log('✅ ADMIN user seeded from environment configuration.');
  } else {
    console.log(`✅ Admin bootstrap user ready: ${adminSeedEmail} / ${adminSeedPassword}`);
  }
};

app.listen(PORT, async () => {
  try {
    await ensureAdminUser();

    await runLoanAutomation('startup');
    startLoanAutomationJob();
    console.log('✅ Loan automation initialized (startup sweep + daily cron)');
  } catch (error) {
    console.log('Warning: Seed failed:', error.message);
  }
  
  console.log(`Server is running on port ${PORT}`);
});
