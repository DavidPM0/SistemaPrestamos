const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const { authMiddleware, roleMiddleware } = require('../middlewares/auth');
const { loginRateLimit } = require('../middlewares/login-rate-limit');

router.post('/register', authMiddleware, roleMiddleware(['ADMIN']), authController.register);
router.post('/login', loginRateLimit, authController.login);
router.get('/me', authMiddleware, authController.me);
router.put('/me', authMiddleware, authController.updateMe);
router.get('/users', authMiddleware, roleMiddleware(['ADMIN']), authController.listUsers);
router.post('/users', authMiddleware, roleMiddleware(['ADMIN']), authController.createUserByAdmin);
router.put('/users/:id', authMiddleware, roleMiddleware(['ADMIN']), authController.updateUserByAdmin);
router.delete('/users/:id', authMiddleware, roleMiddleware(['ADMIN']), authController.deleteUserByAdmin);

module.exports = router;
