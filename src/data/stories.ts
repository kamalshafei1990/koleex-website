// Legacy client fallbacks cannot publish news. Published articles are read
// server-side from Website > Blog & News through hubArticles().
export interface Story { title: string; slug: string; excerpt: string; category: string; date: string; readTime: number; image?: string }
export const stories: Story[] = [];
