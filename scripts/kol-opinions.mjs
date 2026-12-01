const authorNames = new Map([
  ['qinbafrank', '秦巴 Frank'],
  ['xiaomustock', '川沐'],
  ['aleabitoreddit', 'Serenity'],
  ['thankucrypto', '熬鹰'],
  ['iiiinvest', '电鱼哥'],
  ['lianshangbiji', '发财姐'],
  ['cc235169', 'Mikasa'],
  ['artofspecuycky', 'Art of Speculation'],
]);
const horizons = ['短期', '中期', '长期', '未注明'];
const directions = ['多', '空', '中性'];
const scopes = ['大盘', '板块'];
const archiveLink = (row) => row.archive === undefined || (typeof row.archive === 'string' && (
  /^https:\/\/www\.trackserenity\.com\/posts\/\d{4}-\d{2}-\d{2}$/.test(row.archive) &&
    row.author.toLowerCase() === 'aleabitoreddit' && row.archive.endsWith(row.postedAt.slice(0, 10)) ||
  /^https:\/\/xzhishu\.com\/tweets\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.archive) ||
  row.archive === 'https://offmedian.com/kol/' + row.author));
const timestamp = (value) =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().replace('.000Z', 'Z') === value.replace('.000Z', 'Z');

export function prepareOpinions(report, names = authorNames) {
  if (!report || !Array.isArray(report.opinions) || report.opinions.length > 1000 ||
      (report.opinions.length ? !timestamp(report.asOf) : report.asOf !== null)) {
    throw new Error('Invalid opinions snapshot');
  }
  const latest = new Map();
  for (const row of report.opinions) {
    if (!row || !scopes.includes(row.scope) ||
        typeof row.subject !== 'string' || !/^[\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z0-9 ]{1,23}$/u.test(row.subject) ||
        !horizons.includes(row.horizon) || !directions.includes(row.direction) ||
        typeof row.author !== 'string' || !names.has(row.author.toLowerCase()) ||
        typeof row.summary !== 'string' || !row.summary.trim() || row.summary.length > 280 ||
        !timestamp(row.postedAt) || Date.parse(row.postedAt) > Date.parse(report.asOf) ||
        typeof row.url !== 'string' ||
        !new RegExp('^https://x\\.com/' + row.author + '/status/[0-9]{5,25}$', 'i').test(row.url) || !archiveLink(row)) {
      throw new Error('Invalid opinion or evidence');
    }
    const key = [row.scope, row.subject, row.horizon, row.author.toLowerCase()].join(':');
    const previous = latest.get(key);
    if (previous && Date.parse(previous.postedAt) === Date.parse(row.postedAt)) {
      if (previous.direction !== row.direction || previous.url !== row.url || previous.archive !== row.archive || previous.summary !== row.summary)
        throw new Error('Conflicting opinions at the same timestamp');
      continue;
    }
    if (!previous || Date.parse(previous.postedAt) < Date.parse(row.postedAt)) latest.set(key, row);
  }
  const groups = new Map();
  for (const row of latest.values()) {
    const key = row.scope + ':' + row.subject;
    if (!groups.has(key)) groups.set(key, { scope: row.scope, subject: row.subject, counts: [0, 0, 0], opinions: [] });
    const group = groups.get(key);
    group.counts[directions.indexOf(row.direction)]++;
    group.opinions.push({ ...row, displayName: names.get(row.author.toLowerCase()) });
  }
  for (const group of groups.values()) {
    group.opinions.sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt));
    // One current stance per author. Simultaneous opposing statements do not cast a vote.
    const authorVotes = new Map();
    for (const opinion of group.opinions) {
      const author = opinion.author.toLowerCase();
      const at = Date.parse(opinion.postedAt);
      const vote = authorVotes.get(author);
      if (!vote) authorVotes.set(author, { at, direction: opinion.direction });
      else if (vote.at === at && vote.direction !== opinion.direction) vote.direction = null;
    }
    group.latestAuthorCounts = [0, 0, 0];
    for (const { direction } of authorVotes.values()) {
      if (direction !== null) group.latestAuthorCounts[directions.indexOf(direction)]++;
    }
    group.byHorizon = horizons.flatMap(horizon => {
      const votes = group.opinions.filter(opinion => opinion.horizon === horizon);
      if (!votes.length) return [];
      const counts = directions.map(direction => votes.filter(opinion => opinion.direction === direction).length);
      const [bull, bear] = counts;
      const consensus = horizon === '未注明' || votes.length < 3 ? null
        : bull * 2 > votes.length ? '偏多'
        : bear * 2 > votes.length ? '偏空'
        : bull && bear ? '多空分歧' : null;
      return [{ horizon, counts, consensus }];
    });
  }
  const authors = group => new Set(group.opinions.map(row => row.author.toLowerCase())).size;
  return { asOf: report.asOf, groups: [...groups.values()].sort((a, b) =>
    scopes.indexOf(a.scope) - scopes.indexOf(b.scope) || authors(b) - authors(a) ||
    a.subject.localeCompare(b.subject, 'zh-CN')) };
}
