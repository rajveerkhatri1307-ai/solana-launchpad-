export default function sitemap() {
  return [
    {
      url: "https://createcrypto.in",
      lastModified: new Date(),
      changeFrequency: "hourly",
      priority: 1,
    },
    { url: "https://createcrypto.in/launchpad", lastModified: new Date(), changeFrequency: "daily", priority: 0.6 },
  ];
}
