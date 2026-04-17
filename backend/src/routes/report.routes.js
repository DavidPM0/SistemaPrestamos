const express = require('express');
const router = express.Router();
const reportController = require('../controllers/report.controller');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

router.get('/overview', reportController.getOverview);

module.exports = router;
