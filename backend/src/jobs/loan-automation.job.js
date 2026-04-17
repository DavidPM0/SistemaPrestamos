const cron = require('node-cron');
const { runLoanAutomation } = require('../services/loan-finance.service');

function startLoanAutomationJob() {
  // Every day at 00:00 local server time.
  cron.schedule('0 0 * * *', async () => {
    try {
      const processed = await runLoanAutomation('cron-daily');
      console.log(`[loan-automation] Processed ${processed} loans`);
    } catch (error) {
      console.error('[loan-automation] Failed:', error.message);
    }
  });
}

module.exports = { startLoanAutomationJob };
