require('dotenv').config();
const prisma = require('./src/prisma');
const bcrypt = require('bcryptjs');

const isProduction = process.env.NODE_ENV === 'production';

const adminSeedEmail = process.env.ADMIN_SEED_EMAIL || (!isProduction ? 'admin@prueba.com' : '');
const adminSeedPassword = process.env.ADMIN_SEED_PASSWORD || (!isProduction ? 'admin123' : '');
const adminSeedName = process.env.ADMIN_SEED_NAME || 'Administrador Experto';

const normalizeKey = (value) => {
  if (typeof value !== 'string') return '';
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
};

const buildGuarantorFingerprint = (guarantor) => {
  const nameKey = normalizeKey(guarantor.name);
  const phoneKey = normalizeKey((guarantor.phone || '').replace(/\D/g, ''));
  const addressKey = normalizeKey(guarantor.address || '');

  if (nameKey && phoneKey) return `n:${nameKey}|p:${phoneKey}`;
  if (nameKey && addressKey) return `n:${nameKey}|a:${addressKey}`;
  return null;
};

const upsertSharedGuarantor = async (guarantor) => {
  const fingerprint = buildGuarantorFingerprint(guarantor);

  if (fingerprint) {
    return prisma.guarantor.upsert({
      where: { fingerprint },
      update: {
        name: guarantor.name,
        phone: guarantor.phone,
        address: guarantor.address,
        relation: guarantor.relation,
      },
      create: {
        name: guarantor.name,
        phone: guarantor.phone,
        address: guarantor.address,
        relation: guarantor.relation,
        fingerprint,
      },
    });
  }

  return prisma.guarantor.create({
    data: guarantor,
  });
};

async function seed() {
  console.log('Iniciando seed de datos de prueba...\n');

  if (!adminSeedEmail || !adminSeedPassword) {
    throw new Error('Define ADMIN_SEED_EMAIL y ADMIN_SEED_PASSWORD para ejecutar seed en produccion.');
  }

  const salt = await bcrypt.genSalt(10);

  // 1) Usuarios
  const admin = await prisma.user.upsert({
    where: { email: adminSeedEmail },
    update: {
      name: adminSeedName,
      role: 'ADMIN',
    },
    create: {
      email: adminSeedEmail,
      name: adminSeedName,
      password: await bcrypt.hash(adminSeedPassword, salt),
      role: 'ADMIN',
    },
  });

  const cobrador1 = await prisma.user.upsert({
    where: { email: 'carlos.cobrador@prueba.com' },
    update: {},
    create: {
      email: 'carlos.cobrador@prueba.com',
      name: 'Carlos Mendez',
      password: await bcrypt.hash('cobrador123', salt),
      role: 'COBRADOR',
    },
  });

  const cobrador2 = await prisma.user.upsert({
    where: { email: 'lucia.cobrador@prueba.com' },
    update: {},
    create: {
      email: 'lucia.cobrador@prueba.com',
      name: 'Lucia Ramirez',
      password: await bcrypt.hash('cobrador123', salt),
      role: 'COBRADOR',
    },
  });

  const inversionista = await prisma.user.upsert({
    where: { email: 'roberto.inv@prueba.com' },
    update: {},
    create: {
      email: 'roberto.inv@prueba.com',
      name: 'Roberto Salazar',
      password: await bcrypt.hash('inversor123', salt),
      role: 'INVERSIONISTA',
    },
  });

  console.log('Usuarios listos:', [admin, cobrador1, cobrador2, inversionista].map((u) => u.email).join(', '));

  // 2) Clientes con referencias multiples
  const clientsData = [
    {
      name: 'Maria Elena Torres',
      phone: '555-1001',
      address: 'Av. Insurgentes 450, Col. Roma',
      references: ['Tienda de abarrotes en esquina', 'Casa con porton blanco'],
      assignedToId: cobrador1.id,
    },
    {
      name: 'Jose Luis Hernandez',
      phone: '555-1002',
      address: 'Calle 5 de Mayo 120, Centro',
      references: ['Frente a la iglesia principal', 'A una cuadra del parque'],
      assignedToId: cobrador1.id,
    },
    {
      name: 'Ana Patricia Morales',
      phone: '555-1003',
      address: 'Blvd. Lopez Mateos 890, Col. Jardines',
      references: ['Casa azul con porton negro', 'Frente a una papeleria'],
      assignedToId: cobrador2.id,
    },
    {
      name: 'Francisco Javier Diaz',
      phone: '555-1004',
      address: 'Calzada Independencia 234, Col. Centro',
      references: ['Junto a la farmacia Guadalajara'],
      assignedToId: cobrador1.id,
    },
    {
      name: 'Rosa Maria Lopez',
      phone: '555-1005',
      address: 'Av. Universidad 567, Col. Del Valle',
      references: ['Edificio con balcones verdes', 'Porton cafe oscuro'],
      assignedToId: cobrador2.id,
    },
    {
      name: 'Pedro Martinez Soto',
      phone: '555-1006',
      address: 'Privada San Jose 12, Fracc. Las Palmas',
      references: ['Al fondo del fraccionamiento'],
      assignedToId: cobrador2.id,
    },
    {
      name: 'Guadalupe Sanchez',
      phone: '555-1007',
      address: 'Calle Morelos 345, Col. Juarez',
      references: ['A dos cuadras del mercado'],
      assignedToId: cobrador1.id,
    },
    {
      name: 'Ricardo Flores Galvan',
      phone: '555-1008',
      address: 'Av. Constitucion 678, Col. Reforma',
      references: ['Negocio de papeleria'],
      assignedToId: cobrador1.id,
    },
  ];

  const clients = [];
  for (const c of clientsData) {
    const client = await prisma.client.create({
      data: {
        name: c.name,
        phone: c.phone,
        address: c.address,
        reference: c.references[0] || null,
        assignedToId: c.assignedToId,
        references: {
          create: c.references.map((value) => ({ value })),
        },
      },
    });
    clients.push(client);
  }
  console.log(`${clients.length} clientes creados`);

  // 3) Avales compartidos (centralizados)
  const sharedGuarantorsData = {
    laura: { name: 'Laura Torres Vega', phone: '555-2001', address: 'Av. Insurgentes 452', relation: 'Hermana' },
    miguel: { name: 'Miguel Hernandez Ruiz', phone: '555-2002', address: 'Calle 5 de Mayo 125', relation: 'Padre' },
    carmen: { name: 'Carmen Morales Juarez', phone: '555-2003', address: 'Blvd. Lopez Mateos 895', relation: 'Madre' },
    arturo: { name: 'Arturo Diaz Mendoza', phone: '555-2004', address: 'Calzada Independencia 240', relation: 'Hermano' },
    isabel: { name: 'Isabel Lopez Ramos', phone: '555-2005', address: 'Av. Universidad 570', relation: 'Hija' },
    jorge: { name: 'Jorge Martinez Luna', phone: '555-2006', address: 'Privada San Jose 15', relation: 'Esposa' },
  };

  const sharedGuarantors = {};
  for (const [key, data] of Object.entries(sharedGuarantorsData)) {
    sharedGuarantors[key] = await upsertSharedGuarantor(data);
  }

  const guarantorLinksData = [
    { clientId: clients[0].id, guarantorId: sharedGuarantors.laura.id, relation: 'Hermana' },
    { clientId: clients[1].id, guarantorId: sharedGuarantors.miguel.id, relation: 'Padre' },
    { clientId: clients[2].id, guarantorId: sharedGuarantors.carmen.id, relation: 'Madre' },
    { clientId: clients[3].id, guarantorId: sharedGuarantors.arturo.id, relation: 'Hermano' },
    { clientId: clients[4].id, guarantorId: sharedGuarantors.isabel.id, relation: 'Hija' },
    { clientId: clients[5].id, guarantorId: sharedGuarantors.jorge.id, relation: 'Esposa' },
    // Reutilizados en otro cliente para validar centralizacion
    { clientId: clients[6].id, guarantorId: sharedGuarantors.laura.id, relation: 'Tia' },
    { clientId: clients[7].id, guarantorId: sharedGuarantors.jorge.id, relation: 'Cuñado' },
  ];

  await prisma.clientGuarantor.createMany({
    data: guarantorLinksData,
    skipDuplicates: true,
  });
  console.log(`${guarantorLinksData.length} enlaces cliente-aval creados`);

  // 4) Prestamos
  const loansData = [
    { amount: 5000, interestRate: 10, startDate: daysAgo(30), dueDate: daysFromNow(60), status: 'ACTIVO', clientId: clients[0].id, investorId: inversionista.id },
    { amount: 10000, interestRate: 10, startDate: daysAgo(15), dueDate: daysFromNow(75), status: 'ACTIVO', clientId: clients[1].id, investorId: inversionista.id },
    { amount: 3000, interestRate: 10, startDate: daysAgo(45), dueDate: daysFromNow(45), status: 'ACTIVO', clientId: clients[2].id, investorId: inversionista.id },
    { amount: 8000, interestRate: 10, startDate: daysAgo(10), dueDate: daysFromNow(80), status: 'ACTIVO', clientId: clients[3].id, investorId: inversionista.id },
    { amount: 15000, interestRate: 10, startDate: daysAgo(20), dueDate: daysFromNow(70), status: 'ACTIVO', clientId: clients[4].id, investorId: inversionista.id },
    { amount: 2000, interestRate: 10, startDate: daysAgo(5), dueDate: daysFromNow(85), status: 'ACTIVO', clientId: clients[5].id, investorId: inversionista.id },
    { amount: 4000, interestRate: 10, startDate: daysAgo(90), dueDate: daysAgo(1), status: 'LIQUIDADO', clientId: clients[6].id, investorId: inversionista.id },
    { amount: 6000, interestRate: 10, startDate: daysAgo(120), dueDate: daysAgo(30), status: 'VENCIDO', clientId: clients[7].id, investorId: inversionista.id },
  ];

  const loans = [];
  for (const l of loansData) {
    const loan = await prisma.loan.create({ data: l });
    loans.push(loan);
  }
  console.log(`${loans.length} prestamos creados`);

  // 5) Pagos
  const paymentsData = [
    { amount: 500, date: daysAgo(25), loanId: loans[0].id, userId: cobrador1.id },
    { amount: 500, date: daysAgo(18), loanId: loans[0].id, userId: cobrador1.id },
    { amount: 500, date: daysAgo(11), loanId: loans[0].id, userId: cobrador1.id },
    { amount: 500, date: daysAgo(4), loanId: loans[0].id, userId: cobrador1.id },
    { amount: 1000, date: daysAgo(12), loanId: loans[1].id, userId: cobrador1.id },
    { amount: 1000, date: daysAgo(5), loanId: loans[1].id, userId: cobrador2.id },
    { amount: 300, date: daysAgo(40), loanId: loans[2].id, userId: cobrador2.id },
    { amount: 300, date: daysAgo(33), loanId: loans[2].id, userId: cobrador2.id },
    { amount: 300, date: daysAgo(26), loanId: loans[2].id, userId: cobrador2.id },
    { amount: 300, date: daysAgo(19), loanId: loans[2].id, userId: cobrador2.id },
    { amount: 300, date: daysAgo(12), loanId: loans[2].id, userId: cobrador2.id },
    { amount: 300, date: daysAgo(5), loanId: loans[2].id, userId: cobrador2.id },
    { amount: 800, date: daysAgo(7), loanId: loans[3].id, userId: cobrador1.id },
    { amount: 1500, date: daysAgo(15), loanId: loans[4].id, userId: cobrador1.id },
    { amount: 1500, date: daysAgo(8), loanId: loans[4].id, userId: cobrador2.id },
    { amount: 1500, date: daysAgo(1), loanId: loans[4].id, userId: cobrador1.id },
    { amount: 1100, date: daysAgo(80), loanId: loans[6].id, userId: cobrador1.id },
    { amount: 1100, date: daysAgo(60), loanId: loans[6].id, userId: cobrador1.id },
    { amount: 1100, date: daysAgo(40), loanId: loans[6].id, userId: cobrador2.id },
    { amount: 1100, date: daysAgo(10), loanId: loans[6].id, userId: cobrador2.id },
    { amount: 600, date: daysAgo(60), loanId: loans[7].id, userId: cobrador1.id },
  ];

  for (const p of paymentsData) {
    await prisma.payment.create({ data: p });
  }
  console.log(`${paymentsData.length} pagos creados`);

  console.log('\n==========================================');
  console.log('SEED COMPLETADO');
  console.log('==========================================');
  console.log('Admin para pruebas:');
  console.log(`  Email: ${adminSeedEmail}`);
  console.log(`  Password: ${adminSeedPassword}`);
  console.log(`Datos creados: ${clients.length} clientes, ${Object.keys(sharedGuarantors).length} avales compartidos, ${guarantorLinksData.length} relaciones cliente-aval, ${loans.length} prestamos, ${paymentsData.length} pagos\n`);
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

function daysFromNow(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
}

seed()
  .catch((e) => {
    console.error('Error en seed:', e);
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
