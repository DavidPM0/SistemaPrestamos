const prisma = require('../prisma');
const { parsePagination, shouldPaginate, buildPaginationMeta, normalizeSearchTerm, parsePositiveInt } = require('../utils/pagination');

const MAX_GUARANTORS = 2;
const MAX_REFERENCES = 3;

const normalizeKey = (value) => {
  if (typeof value !== 'string') return '';
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
};

const toOptionalString = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const sanitizeGuarantors = (rawGuarantors) => {
  if (!Array.isArray(rawGuarantors)) return [];

  const seen = new Set();

  return rawGuarantors
    .slice(0, MAX_GUARANTORS)
    .map((guarantor) => ({
      name: typeof guarantor?.name === 'string' ? guarantor.name.trim() : '',
      phone: toOptionalString(guarantor?.phone),
      address: toOptionalString(guarantor?.address),
      relation: toOptionalString(guarantor?.relation),
    }))
    .filter((guarantor) => guarantor.name.length > 0)
    .filter((guarantor) => {
      const key = [
        normalizeKey(guarantor.name),
        normalizeKey(guarantor.phone || ''),
        normalizeKey(guarantor.address || ''),
      ].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

const sanitizeReferences = (rawReferences, rawReference) => {
  const candidates = [];

  if (Array.isArray(rawReferences)) {
    candidates.push(...rawReferences);
  }

  if (typeof rawReference === 'string') {
    candidates.push(rawReference);
  }

  const seen = new Set();
  const output = [];

  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const value = candidate.trim();
    if (!value) continue;

    const key = value.toLowerCase();
    if (seen.has(key)) continue;

    seen.add(key);
    output.push(value);

    if (output.length >= MAX_REFERENCES) break;
  }

  return output;
};

const buildGuarantorFingerprint = (guarantor) => {
  const nameKey = normalizeKey(guarantor.name);
  const phoneKey = normalizeKey((guarantor.phone || '').replace(/\D/g, ''));
  const addressKey = normalizeKey(guarantor.address || '');

  if (nameKey && phoneKey) return `n:${nameKey}|p:${phoneKey}`;
  if (nameKey && addressKey) return `n:${nameKey}|a:${addressKey}`;

  return null;
};

const resolveGuarantor = async (tx, guarantor) => {
  const fingerprint = buildGuarantorFingerprint(guarantor);

  if (fingerprint) {
    return tx.guarantor.upsert({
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

  return tx.guarantor.create({
    data: {
      name: guarantor.name,
      phone: guarantor.phone,
      address: guarantor.address,
      relation: guarantor.relation,
    },
  });
};

const syncClientGuarantors = async (tx, clientId, guarantors) => {
  await tx.clientGuarantor.deleteMany({ where: { clientId } });

  for (const guarantor of guarantors) {
    const guarantorRecord = await resolveGuarantor(tx, guarantor);
    await tx.clientGuarantor.upsert({
      where: {
        clientId_guarantorId: {
          clientId,
          guarantorId: guarantorRecord.id,
        },
      },
      update: {
        relation: guarantor.relation,
      },
      create: {
        clientId,
        guarantorId: guarantorRecord.id,
        relation: guarantor.relation,
      },
    });
  }
};

const getClientScope = (user) => {
  if (!user || user.role === 'ADMIN') return {};
  if (user.role === 'COBRADOR') return { assignedToId: user.id };
  if (user.role === 'INVERSIONISTA') {
    return {
      loans: {
        some: {
          investorId: user.id,
        },
      },
    };
  }
  return { id: -1 };
};

const getClientListInclude = () => ({
  assignedTo: {
    select: { id: true, name: true, email: true, role: true },
  },
  references: {
    select: { id: true, value: true },
  },
  guarantorLinks: {
    include: {
      guarantor: true,
    },
  },
  legacyGuarantors: true,
});

const mapClientOutput = (client) => {
  const referenceValues = Array.isArray(client.references)
    ? client.references
        .map((entry) => (typeof entry?.value === 'string' ? entry.value.trim() : ''))
        .filter((entry) => entry.length > 0)
    : [];

  if (referenceValues.length === 0 && client.reference) {
    referenceValues.push(client.reference);
  }

  const linkedGuarantors = Array.isArray(client.guarantorLinks)
    ? client.guarantorLinks.map((link) => ({
        id: link.guarantor.id,
        name: link.guarantor.name,
        phone: link.guarantor.phone,
        address: link.guarantor.address,
        relation: link.relation || link.guarantor.relation,
      }))
    : [];

  const fallbackLegacyGuarantors = linkedGuarantors.length > 0
    ? []
    : (Array.isArray(client.legacyGuarantors)
      ? client.legacyGuarantors.map((guarantor) => ({
          id: guarantor.id,
          name: guarantor.name,
          phone: guarantor.phone,
          address: guarantor.address,
          relation: guarantor.relation,
        }))
      : []);

  const guarantors = [...linkedGuarantors, ...fallbackLegacyGuarantors];

  const {
    guarantorLinks,
    legacyGuarantors,
    references,
    ...rest
  } = client;

  return {
    ...rest,
    reference: referenceValues[0] || null,
    references: referenceValues,
    guarantors,
  };
};

// Create Client
const createClient = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const { name, phone, address, reference, references, guarantors } = req.body;
    const assignedToRaw = req.body.assignedToId;
    const parsedAssignedTo = assignedToRaw !== undefined ? Number.parseInt(assignedToRaw, 10) : null;
    const assignedToId = req.user.role === 'COBRADOR'
      ? req.user.id
      : (Number.isInteger(parsedAssignedTo) && parsedAssignedTo > 0 ? parsedAssignedTo : null);

    const sanitizedGuarantors = sanitizeGuarantors(guarantors);
    const sanitizedReferences = sanitizeReferences(references, reference);

    const createdClient = await prisma.$transaction(async (tx) => {
      const baseClient = await tx.client.create({
        data: {
          name,
          phone,
          address,
          reference: sanitizedReferences[0] || null,
          assignedToId,
          ...(sanitizedReferences.length > 0
            ? {
                references: {
                  create: sanitizedReferences.map((value) => ({ value })),
                },
              }
            : {}),
        },
      });

      if (sanitizedGuarantors.length > 0) {
        await syncClientGuarantors(tx, baseClient.id, sanitizedGuarantors);
      }

      return tx.client.findUnique({
        where: { id: baseClient.id },
        include: getClientListInclude(),
      });
    });

    res.status(201).json(mapClientOutput(createdClient));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error creating client' });
  }
};

// Get All Clients
const getClients = async (req, res) => {
  try {
    const scope = getClientScope(req.user);
    const search = normalizeSearchTerm(req.query.q);
    const assignedToId = parsePositiveInt(req.query.assignedToId, 0);

    const filters = [scope];

    if (search) {
      filters.push({
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search, mode: 'insensitive' } },
          { address: { contains: search, mode: 'insensitive' } },
          { reference: { contains: search, mode: 'insensitive' } },
          { references: { some: { value: { contains: search, mode: 'insensitive' } } } },
          { guarantorLinks: { some: { guarantor: { name: { contains: search, mode: 'insensitive' } } } } },
          { guarantorLinks: { some: { guarantor: { phone: { contains: search, mode: 'insensitive' } } } } },
        ],
      });
    }

    if (assignedToId > 0) {
      filters.push({ assignedToId });
    }

    const where = filters.length > 1 ? { AND: filters } : filters[0];

    if (shouldPaginate(req.query)) {
      const { page, limit, skip, take } = parsePagination(req.query);
      const [items, total] = await prisma.$transaction([
        prisma.client.findMany({
          where,
          include: getClientListInclude(),
          orderBy: { createdAt: 'desc' },
          skip,
          take,
        }),
        prisma.client.count({ where }),
      ]);

      return res.json({
        items: items.map(mapClientOutput),
        pagination: buildPaginationMeta(total, page, limit),
      });
    }

    const clients = await prisma.client.findMany({
      where,
      include: getClientListInclude(),
      orderBy: { createdAt: 'desc' },
    });

    res.json(clients.map(mapClientOutput));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error fetching clients' });
  }
};

// Get Client by ID
const getClientById = async (req, res) => {
  try {
    const { id } = req.params;
    const scope = getClientScope(req.user);
    const client = await prisma.client.findFirst({
      where: {
        id: parseInt(id, 10),
        ...scope,
      },
      include: {
        ...getClientListInclude(),
        loans: {
          include: {
            payments: true,
            investor: {
              select: { id: true, name: true, email: true, role: true },
            },
          },
        },
      },
    });

    if (!client) {
      return res.status(404).json({ error: 'Client not found' });
    }

    res.json(mapClientOutput(client));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error fetching client' });
  }
};

// Update Client
const updateClient = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const clientId = parseInt(req.params.id, 10);
    const { name, phone, address, reference, references, guarantors } = req.body;
    const scope = getClientScope(req.user);

    const client = await prisma.client.findFirst({
      where: {
        id: clientId,
        ...scope,
      },
    });

    if (!client) {
      return res.status(404).json({ error: 'Client not found' });
    }

    const hasReferencesPayload = Object.prototype.hasOwnProperty.call(req.body, 'references')
      || Object.prototype.hasOwnProperty.call(req.body, 'reference');

    const data = {
      ...(name !== undefined ? { name } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(address !== undefined ? { address } : {}),
    };

    if (req.user.role === 'ADMIN' && Object.prototype.hasOwnProperty.call(req.body, 'assignedToId')) {
      const parsedAssignedTo = req.body.assignedToId ? Number.parseInt(req.body.assignedToId, 10) : null;
      data.assignedToId = Number.isInteger(parsedAssignedTo) && parsedAssignedTo > 0 ? parsedAssignedTo : null;
    }

    if (hasReferencesPayload) {
      const sanitizedReferences = sanitizeReferences(references, reference);
      data.reference = sanitizedReferences[0] || null;
      data.references = {
        deleteMany: {},
        ...(sanitizedReferences.length > 0
          ? {
              create: sanitizedReferences.map((value) => ({ value })),
            }
          : {}),
      };
    }

    const updatedClient = await prisma.$transaction(async (tx) => {
      await tx.client.update({
        where: { id: clientId },
        data,
      });

      if (guarantors !== undefined) {
        const sanitizedGuarantors = sanitizeGuarantors(guarantors);
        await syncClientGuarantors(tx, clientId, sanitizedGuarantors);
      }

      await tx.guarantor.deleteMany({
        where: {
          clientId: null,
          links: { none: {} },
        },
      });

      return tx.client.findUnique({
        where: { id: clientId },
        include: getClientListInclude(),
      });
    });

    res.json(mapClientOutput(updatedClient));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error updating client' });
  }
};

const deleteClient = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const clientId = parseInt(req.params.id, 10);
    if (Number.isNaN(clientId)) {
      return res.status(400).json({ error: 'Invalid client id' });
    }

    const scope = getClientScope(req.user);
    const client = await prisma.client.findFirst({
      where: {
        id: clientId,
        ...scope,
      },
    });

    if (!client) {
      return res.status(404).json({ error: 'Client not found' });
    }

    await prisma.$transaction(async (tx) => {
      const loans = await tx.loan.findMany({
        where: { clientId },
        select: { id: true },
      });
      const loanIds = loans.map((loan) => loan.id);

      if (loanIds.length > 0) {
        await tx.loan.updateMany({
          where: { renewedFromId: { in: loanIds } },
          data: { renewedFromId: null },
        });

        await tx.payment.deleteMany({
          where: { loanId: { in: loanIds } },
        });

        await tx.loan.deleteMany({
          where: { id: { in: loanIds } },
        });
      }

      await tx.clientGuarantor.deleteMany({ where: { clientId } });
      await tx.clientReference.deleteMany({ where: { clientId } });
      await tx.guarantor.deleteMany({ where: { clientId } });

      await tx.guarantor.deleteMany({
        where: {
          clientId: null,
          links: { none: {} },
        },
      });

      await tx.client.delete({ where: { id: clientId } });
    });

    res.json({ message: 'Client deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error deleting client' });
  }
};

module.exports = {
  createClient,
  getClients,
  getClientById,
  updateClient,
  deleteClient,
};
