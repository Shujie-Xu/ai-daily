import { http } from './formats.mjs';

const categories = {
  model: '模型', product: '产品', research: '研究', funding: '融资', policy: '政策',
  event: '事件', agent: '智能体', security: '安全', application: '应用', infrastructure: '基础设施',
  infra: '基础设施', embodied: '具身智能', business: '商业', finance: '金融', robotics: '机器人',
  industry: '产业', safety: '安全', hardware: '硬件', developer: '开发', 'open-source': '开源',
  enterprise: '企业', chip: '芯片', investment: '投资', science: '科学', speech: '语音',
};

// The publisher owns the order and section breaks, including in archived issues.
export function edition({ date, editTime, articles }, base) {
  const time = editTime?.match(/\b([01]\d|2[0-3]):[0-5]\d\b/)?.[0] || '00:00';
  const published = new Date(`${date}T${time}:00+08:00`).toISOString();
  return articles.map((a, index) => {
    const split = index === 0 && a.title.match(/^([^：]{10,})：(.{8,})$/);
    const score = a.heat > 5 ? a.heat / 20 : a.heat;
    const category = a.categories?.[0];
    const url = a.best_url || a.url;
    return {
      id: date + '/' + (a.url || a.title), url, title: a.title,
      date_published: published, summary: a.summary, content_text: a.full_content || a.summary,
      image: http(a.image, base) || undefined, tags: a.tags,
      attachments: a.audio_url ? [{ url: http(a.audio_url, base), mime_type: 'audio/mpeg' }] : undefined,
      _edition: {
        version: 1, date, headline: split ? split[1] : undefined, subhead: split ? split[2] : undefined,
        section: score >= 4 ? '重点报道' : score >= 3 ? '行业动态' : '更多关注',
        category: categories[category] || category, context: a.context,
      },
    };
  });
}
