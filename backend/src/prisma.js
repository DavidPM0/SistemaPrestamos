require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

function getDirectUrl() {
  const dbUrl = process.env.DATABASE_URL || '';
  const match = dbUrl.match(/api_key=(.+)$/);
  if (match) {
    try {
      const decoded = Buffer.from(match[1], 'base64').toString('utf-8');
      const json = JSON.parse(decoded);
      return json.databaseUrl;
    } catch (e) {
      console.error('Failed to decode DATABASE_URL:', e.message);
    }
  }

  return dbUrl;
}

const directUrl = getDirectUrl();
const adapter = new PrismaPg(directUrl);
const prisma = new PrismaClient({ adapter });

module.exports = prisma;
