const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value || ''), 10);
  if (Number.isNaN(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parsePagination(query) {
  const page = parsePositiveInt(query.page, DEFAULT_PAGE);
  const requestedLimit = parsePositiveInt(query.limit, DEFAULT_LIMIT);
  const limit = Math.min(requestedLimit, MAX_LIMIT);

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    take: limit,
  };
}

function shouldPaginate(query) {
  if (!query) return false;
  if (Object.prototype.hasOwnProperty.call(query, 'page')) return true;
  if (Object.prototype.hasOwnProperty.call(query, 'limit')) return true;
  if (String(query.paginate || '').toLowerCase() === 'true') return true;
  return false;
}

function buildPaginationMeta(total, page, limit) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

function normalizeSearchTerm(rawValue) {
  const value = String(rawValue || '').trim();
  return value.length > 0 ? value : '';
}

module.exports = {
  parsePositiveInt,
  parsePagination,
  shouldPaginate,
  buildPaginationMeta,
  normalizeSearchTerm,
};
