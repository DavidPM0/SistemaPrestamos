const prisma = require('../prisma');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { registerFailedLogin, clearLoginFailures } = require('../middlewares/login-rate-limit');
const { parsePagination, shouldPaginate, buildPaginationMeta, normalizeSearchTerm } = require('../utils/pagination');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required');
}

const ALLOWED_ROLES = new Set(['ADMIN', 'COBRADOR', 'INVERSIONISTA']);

const USER_SELECT = { id: true, email: true, name: true, role: true, createdAt: true, updatedAt: true };
const ADMIN_USER_SELECT = {
  ...USER_SELECT,
  _count: {
    select: {
      payments: true,
      assignedClients: true,
      investorLoans: true,
    },
  },
};

const register = async (req, res) => {
  try {
    const { email, password, name, role } = req.body;

    if (!email || !password || !name) {
      return res.status(400).json({ error: 'email, password and name are required' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    if (!normalizedEmail) {
      return res.status(400).json({ error: 'A valid email is required' });
    }

    const normalizedRole = typeof role === 'string' ? role.trim().toUpperCase() : undefined;
    if (normalizedRole && !ALLOWED_ROLES.has(normalizedRole)) {
      return res.status(400).json({ error: 'Invalid role provided' });
    }

    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const userToCreate = {
      email: normalizedEmail,
      password: hashedPassword,
      name: String(name).trim(),
    };
    
    if (normalizedRole) {
      userToCreate.role = normalizedRole;
    }

    const user = await prisma.user.create({
      data: userToCreate
    });

    res.status(201).json({ message: 'User created successfully', user: { id: user.id, email: user.email, role: user.role } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error during registration' });
  }
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!normalizedEmail || !password) {
      return res.status(400).json({
        message: 'Credenciales invalidas. Verifica tu correo y contrasena.',
        error: 'Invalid credentials',
      });
    }

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      registerFailedLogin(req.loginRateLimitKey);
      return res.status(400).json({
        message: 'Credenciales invalidas. Verifica tu correo y contrasena.',
        error: 'Invalid credentials',
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      registerFailedLogin(req.loginRateLimitKey);
      return res.status(400).json({
        message: 'Credenciales invalidas. Verifica tu correo y contrasena.',
        error: 'Invalid credentials',
      });
    }

    clearLoginFailures(req.loginRateLimitKey);

    const payload = {
      id: user.id,
      role: user.role
    };

    const token = jwt.sign(payload, JWT_SECRET, {
      expiresIn: '12h'
    });

    res.json({ token, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error during login' });
  }
};

const me = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: USER_SELECT
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json(user);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error fetching profile' });
  }
};

const updateMe = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    const currentUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!currentUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    const data = {};
    if (typeof name === 'string' && name.trim()) {
      data.name = name.trim();
    }

    if (typeof email === 'string' && email.trim()) {
      const nextEmail = email.trim().toLowerCase();
      const emailTaken = await prisma.user.findFirst({
        where: {
          email: nextEmail,
          id: { not: req.user.id },
        },
      });

      if (emailTaken) {
        return res.status(400).json({ error: 'Email already in use' });
      }

      data.email = nextEmail;
    }

    if (typeof password === 'string' && password.trim()) {
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }
      const salt = await bcrypt.genSalt(10);
      data.password = await bcrypt.hash(password, salt);
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data,
      select: USER_SELECT,
    });

    res.json({ message: 'Profile updated', user: updated });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error updating profile' });
  }
};

const listUsers = async (req, res) => {
  try {
    const { role } = req.query;
    const search = normalizeSearchTerm(req.query.q);
    const filters = [];

    if (role) {
      filters.push({ role: String(role) });
    }

    if (search) {
      const roleCandidates = ['ADMIN', 'COBRADOR', 'INVERSIONISTA'].filter((item) =>
        item.includes(search.toUpperCase())
      );

      filters.push({
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          ...(roleCandidates.length > 0 ? [{ role: { in: roleCandidates } }] : []),
        ],
      });
    }

    const where = filters.length > 0 ? { AND: filters } : {};

    if (shouldPaginate(req.query)) {
      const { page, limit, skip, take } = parsePagination(req.query);
      const [items, total] = await prisma.$transaction([
        prisma.user.findMany({
          where,
          select: ADMIN_USER_SELECT,
          orderBy: { createdAt: 'desc' },
          skip,
          take,
        }),
        prisma.user.count({ where }),
      ]);

      return res.json({
        items,
        pagination: buildPaginationMeta(total, page, limit),
      });
    }

    const users = await prisma.user.findMany({
      where,
      select: ADMIN_USER_SELECT,
      orderBy: { createdAt: 'desc' }
    });

    res.json(users);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error fetching users' });
  }
};

const deleteUserByAdmin = async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    if (Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    if (userId === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own account' });
    }

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: ADMIN_USER_SELECT,
    });

    if (!target) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (target._count.payments > 0 || target._count.assignedClients > 0 || target._count.investorLoans > 0) {
      return res.status(400).json({
        error: 'User has related records and cannot be deleted',
        details: {
          payments: target._count.payments,
          assignedClients: target._count.assignedClients,
          investorLoans: target._count.investorLoans,
        },
      });
    }

    await prisma.user.delete({ where: { id: userId } });
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error deleting user' });
  }
};

const createUserByAdmin = async (req, res) => {
  try {
    const { email, password, name, role } = req.body;

    if (!email || !password || !name || !role) {
      return res.status(400).json({ error: 'email, password, name and role are required' });
    }

    const normalizedRole = String(role).trim().toUpperCase();
    if (!ALLOWED_ROLES.has(normalizedRole)) {
      return res.status(400).json({ error: 'Invalid role provided' });
    }

    const existingUser = await prisma.user.findUnique({ where: { email: String(email).toLowerCase() } });
    if (existingUser) {
      return res.status(400).json({ error: 'User already exists' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const created = await prisma.user.create({
      data: {
        email: String(email).toLowerCase(),
        password: hashedPassword,
        name: String(name).trim(),
        role: normalizedRole,
      },
      select: USER_SELECT,
    });

    res.status(201).json({ message: 'User created successfully', user: created });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error creating user' });
  }
};

const updateUserByAdmin = async (req, res) => {
  try {
    const userId = parseInt(req.params.id);
    if (Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Invalid user id' });
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    const { name, email, password, role } = req.body;
    const data = {};

    if (typeof name === 'string' && name.trim()) {
      data.name = name.trim();
    }

    if (typeof email === 'string' && email.trim()) {
      const nextEmail = email.trim().toLowerCase();
      const emailTaken = await prisma.user.findFirst({
        where: {
          email: nextEmail,
          id: { not: userId },
        },
      });

      if (emailTaken) {
        return res.status(400).json({ error: 'Email already in use' });
      }

      data.email = nextEmail;
    }

    if (typeof role === 'string' && role.trim()) {
      const normalizedRole = role.trim().toUpperCase();
      if (!ALLOWED_ROLES.has(normalizedRole)) {
        return res.status(400).json({ error: 'Invalid role provided' });
      }
      data.role = normalizedRole;
    }

    if (typeof password === 'string' && password.trim()) {
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }
      const salt = await bcrypt.genSalt(10);
      data.password = await bcrypt.hash(password, salt);
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      select: USER_SELECT,
    });

    res.json({ message: 'User updated successfully', user: updated });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error updating user' });
  }
};

module.exports = {
  register,
  login,
  me,
  updateMe,
  listUsers,
  createUserByAdmin,
  updateUserByAdmin,
  deleteUserByAdmin
};
