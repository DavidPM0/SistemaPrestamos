const express = require('express');
const router = express.Router();
const loanController = require('../controllers/loan.controller');
const { authMiddleware, roleMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

router.get('/collection/daily', loanController.getDailyCollectionSheet);
router.get('/automation/status', loanController.getAutomationSyncStatus);

router.post('/', roleMiddleware(['ADMIN', 'COBRADOR']), loanController.createLoan);
router.get('/', loanController.getLoans);
router.get('/:id', loanController.getLoanById);
router.put('/:id', roleMiddleware(['ADMIN', 'COBRADOR']), loanController.updateLoan);
router.patch('/:id/status', roleMiddleware(['ADMIN', 'COBRADOR']), loanController.updateLoanStatus);
router.delete('/:id', roleMiddleware(['ADMIN', 'COBRADOR']), loanController.deleteLoan);

module.exports = router;
