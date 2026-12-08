// Throwing placeholders until the connector and renderer builders fill connectors/<name>/, media/, render/.
import type {
  AuditSources,
  FactsSource,
  ImageGenerator,
  KnowledgeBase,
  MediaStore,
  MetricoolClient,
  MetricoolOAuth,
  SiteConnector,
  TemplateRenderer,
} from "./types.js";

const notImplemented = (name: string) => () => Promise.reject(new Error(`not implemented: ${name}`));

export const stubKnowledgeBase: KnowledgeBase = {
  search: notImplemented("KnowledgeBase.search"),
  getEntries: notImplemented("KnowledgeBase.getEntries"),
  addConfirmed: notImplemented("KnowledgeBase.addConfirmed"),
};

export const stubFactsSource: FactsSource = { load: notImplemented("FactsSource.load") };

export const stubMetricool = (): MetricoolClient => ({
  listBrands: notImplemented("MetricoolClient.listBrands"),
  schedulePost: notImplemented("MetricoolClient.schedulePost"),
  getScheduledPosts: notImplemented("MetricoolClient.getScheduledPosts"),
  getPostMetrics: notImplemented("MetricoolClient.getPostMetrics"),
  bestTime: notImplemented("MetricoolClient.bestTime"),
  getGbpSearchKeywords: notImplemented("MetricoolClient.getGbpSearchKeywords"),
  getAnalytics: notImplemented("MetricoolClient.getAnalytics"),
});

export const stubMetricoolOAuth: MetricoolOAuth = {
  start: notImplemented("MetricoolOAuth.start"),
  finish: notImplemented("MetricoolOAuth.finish"),
};

export const stubSite = (): SiteConnector => ({
  capabilities: { pages: false, posts: false, media: false, checks: false },
  describe: notImplemented("SiteConnector.describe"),
  list: notImplemented("SiteConnector.list"),
  get: notImplemented("SiteConnector.get"),
  propose: notImplemented("SiteConnector.propose"),
  status: notImplemented("SiteConnector.status"),
});

export const stubMediaStore: MediaStore = { put: notImplemented("MediaStore.put") };
export const stubRenderer: TemplateRenderer = { render: notImplemented("TemplateRenderer.render") };
export const stubImageGenerator: ImageGenerator = { generate: notImplemented("ImageGenerator.generate") };
export const stubAuditSources: AuditSources = { collect: notImplemented("AuditSources.collect") };
