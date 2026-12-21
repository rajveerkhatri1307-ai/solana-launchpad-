export default function sitemap() {
  return [
    {
      url: "https://pumproyal.fun",
      lastModified: new Date(),
      changeFrequency: "hourly",
      priority: 1,
    },
    { url: "https://pumproyal.fun/launchpad", lastModified: new Date(), changeFrequency: "daily", priority: 0.6 },
  ];
}
