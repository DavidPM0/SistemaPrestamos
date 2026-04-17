console.log('Step 1: Loading dotenv');
require('dotenv').config();
console.log('Step 1.1: DB URL from env:', process.env.DATABASE_URL);
console.log('Step 2: Loading Prisma');
try {
  const prisma = require('./src/prisma');
  console.log('Step 3: Prisma loaded');
  prisma.$connect()
    .then(() => console.log('Step 4: Database Connected!'))
    .catch(e => {
        console.error('Step 4 FAILED: Connection error');
        console.error(e.message);
        process.exit(1);
    });
} catch (e) {
  console.error('FAILED at Step 2/3: require("./src/prisma")');
  console.error(e.message);
  console.error(e.stack);
  process.exit(1);
}
