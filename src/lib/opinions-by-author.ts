export const sides = ['多', '空'] as const;
type Side = typeof sides[number];
type Opinion = { author: string; displayName: string; direction: Side | '中性'; summary: string; postedAt: string; url: string; archive?: string };
type Group = { scope: string; subject: string; opinions: Opinion[] };
export type OpinionReport = { asOf: string | null; groups: Group[]; avatars?: Record<string,string> };
type DirectionalOpinion = Opinion & {direction: Side};
type Topic = { scope: string; subject: string; at: number; stances: DirectionalOpinion[] };
type Author = { id: string; name: string; at: number; topics: Map<string, Topic> };

export function opinionsByAuthor(groups: Group[]) {
  const authors = new Map<string, Author>();
  for (const {scope, subject, opinions} of groups) {
    const topicKey = scope + ':' + subject;
    for (const item of opinions) {
      const {direction} = item;
      if (direction === '中性') continue;
      const stance = {...item, direction};
      const id = item.author.toLowerCase(), at = Date.parse(item.postedAt);
      let author = authors.get(id);
      if (!author) {
        author = {id, name:item.displayName, at, topics:new Map()};
        authors.set(id, author);
      }
      author.at = Math.max(author.at, at);
      const topic = author.topics.get(topicKey);
      if (!topic || at > topic.at) {
        author.topics.set(topicKey, {scope, subject, at, stances:[stance]});
      } else if (at === topic.at && !topic.stances.some(stance => stance.direction === item.direction)) {
        topic.stances.push(stance);
      }
    }
  }
  return [...authors.values()].sort((a,b) => b.at-a.at || a.name.localeCompare(b.name,'zh-CN')).map(({id, name, at, topics}) => {
    const latest = new Set<Side>();
    const sorted = [...topics.values()].sort((a,b) => Number(b.scope === '大盘')-Number(a.scope === '大盘') ||
      b.at-a.at || a.subject.localeCompare(b.subject,'zh-CN'));
    for (const topic of sorted) {
      if (topic.at === at) for (const {direction} of topic.stances) latest.add(direction);
    }
    return {id, name, vote: latest.size === 1 ? [...latest][0] : null, topics:sorted};
  });
}
