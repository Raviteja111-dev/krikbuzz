function toDateKey(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 10);
  return date.toISOString().slice(0, 10);
}

function toMonthKey(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return new Date().toISOString().slice(0, 7) + '-01';
  return `${date.toISOString().slice(0, 7)}-01`;
}

export function createCricketApiQuota({ pool, provider = 'cricketdata', now = () => new Date() } = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createCricketApiQuota requires a database pool');
  }

  async function reserve({ dailyLimit = 100 } = {}) {
    const limit = Math.max(1, Number.isFinite(Number(dailyLimit)) ? Math.trunc(Number(dailyLimit)) : 100);
    const date = toDateKey(now());

    const result = await pool.query(
      `insert into cricket_api_quota (provider, usage_date, hits_used, hits_limit, exhausted)
       values ($1, $2::date, 1, $3, false)
       on conflict (provider, usage_date) do update
         set hits_used = cricket_api_quota.hits_used + 1,
             hits_limit = excluded.hits_limit,
             updated_at = now()
         where cricket_api_quota.exhausted = false
           and cricket_api_quota.hits_used < excluded.hits_limit
       returning hits_used, hits_limit, exhausted`,
      [provider, date, limit],
    );

    if (result.rows[0]) {
      const row = result.rows[0];
      const used = Number(row.hits_used);
      const rowLimit = Number(row.hits_limit);
      const exhausted = Boolean(row.exhausted) || used >= rowLimit;
      return {
        allowed: true,
        provider,
        date,
        used,
        limit: rowLimit,
        remaining: Math.max(0, rowLimit - used),
        exhausted,
      };
    }

    const status = await getStatus({ dailyLimit: limit });
    return { allowed: false, ...status, exhausted: true };
  }

  async function markExhausted({ dailyLimit = 100 } = {}) {
    const date = toDateKey(now());
    const limit = Math.max(1, Number.isFinite(Number(dailyLimit)) ? Math.trunc(Number(dailyLimit)) : 100);
    await pool.query(
      `insert into cricket_api_quota (provider, usage_date, hits_used, hits_limit, exhausted)
       values ($1, $2::date, $3, $3, true)
       on conflict (provider, usage_date) do update
         set hits_used = greatest(cricket_api_quota.hits_used, cricket_api_quota.hits_limit),
             exhausted = true,
             updated_at = now()`,
      [provider, date, limit],
    );
    return getStatus({ dailyLimit: limit });
  }

  async function getStatus({ dailyLimit = 100 } = {}) {
    const date = toDateKey(now());
    const limit = Math.max(1, Number.isFinite(Number(dailyLimit)) ? Math.trunc(Number(dailyLimit)) : 100);
    const result = await pool.query(
      `select hits_used, hits_limit, exhausted
       from cricket_api_quota
       where provider = $1 and usage_date = $2::date`,
      [provider, date],
    );
    const row = result.rows[0];
    const used = row ? Number(row.hits_used) : 0;
    const effectiveLimit = row ? Number(row.hits_limit) : limit;
    const exhausted = row ? Boolean(row.exhausted) || used >= effectiveLimit : false;
    return {
      provider,
      date,
      used,
      limit: effectiveLimit,
      remaining: exhausted ? 0 : Math.max(0, effectiveLimit - used),
      exhausted,
    };
  }

  async function reserveMonthly({ monthlyLimit = 1000 } = {}) {
    const limit = Math.max(1, Number.isFinite(Number(monthlyLimit)) ? Math.trunc(Number(monthlyLimit)) : 1000);
    const month = toMonthKey(now());
    const result = await pool.query(
      `insert into cricket_api_monthly_quota (provider, usage_month, hits_used, hits_limit, exhausted)
       values ($1, $2::date, 1, $3, false)
       on conflict (provider, usage_month) do update
         set hits_used = cricket_api_monthly_quota.hits_used + 1,
             hits_limit = excluded.hits_limit,
             updated_at = now()
         where cricket_api_monthly_quota.exhausted = false
           and cricket_api_monthly_quota.hits_used < excluded.hits_limit
       returning hits_used, hits_limit, exhausted`,
      [provider, month, limit],
    );
    if (result.rows[0]) {
      const row = result.rows[0];
      const used = Number(row.hits_used);
      const rowLimit = Number(row.hits_limit);
      const exhausted = Boolean(row.exhausted) || used >= rowLimit;
      return {
        allowed: true,
        provider,
        month,
        used,
        limit: rowLimit,
        remaining: Math.max(0, rowLimit - used),
        exhausted,
      };
    }
    const status = await getMonthlyStatus({ monthlyLimit: limit });
    return { allowed: false, ...status, exhausted: true };
  }

  async function markMonthlyExhausted({ monthlyLimit = 1000 } = {}) {
    const month = toMonthKey(now());
    const limit = Math.max(1, Number.isFinite(Number(monthlyLimit)) ? Math.trunc(Number(monthlyLimit)) : 1000);
    await pool.query(
      `insert into cricket_api_monthly_quota (provider, usage_month, hits_used, hits_limit, exhausted)
       values ($1, $2::date, $3, $3, true)
       on conflict (provider, usage_month) do update
         set hits_used = greatest(cricket_api_monthly_quota.hits_used, cricket_api_monthly_quota.hits_limit),
             exhausted = true,
             updated_at = now()`,
      [provider, month, limit],
    );
    return getMonthlyStatus({ monthlyLimit: limit });
  }

  async function getMonthlyStatus({ monthlyLimit = 1000 } = {}) {
    const month = toMonthKey(now());
    const limit = Math.max(1, Number.isFinite(Number(monthlyLimit)) ? Math.trunc(Number(monthlyLimit)) : 1000);
    const result = await pool.query(
      `select hits_used, hits_limit, exhausted
       from cricket_api_monthly_quota
       where provider = $1 and usage_month = $2::date`,
      [provider, month],
    );
    const row = result.rows[0];
    const used = row ? Number(row.hits_used) : 0;
    const effectiveLimit = row ? Number(row.hits_limit) : limit;
    const exhausted = row ? Boolean(row.exhausted) || used >= effectiveLimit : false;
    return {
      provider,
      month,
      used,
      limit: effectiveLimit,
      remaining: exhausted ? 0 : Math.max(0, effectiveLimit - used),
      exhausted,
    };
  }

  return {
    reserve,
    markExhausted,
    getStatus,
    reserveMonthly,
    markMonthlyExhausted,
    getMonthlyStatus,
    dateKey: () => toDateKey(now()),
  };
}
