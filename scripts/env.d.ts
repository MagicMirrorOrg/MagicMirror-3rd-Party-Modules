export {};

declare global {
  namespace NodeJS {
    interface ProcessEnv {
      BITBUCKET_APP_PASSWORD?: string;
      BITBUCKET_USERNAME?: string;
      CHANGED_FILES?: string;
      CODEBERG_TOKEN?: string;
      FORCE_REFRESH?: string;
      GITHUB_TOKEN?: string;
      GITLAB_TOKEN?: string;
      LOG_FORMAT?: string;
      LOG_LEVEL?: string;
      PIPELINE_CACHE_DISABLED?: string;
      PIPELINE_CATALOGUE_REVISION?: string;
      PIPELINE_LOG_RETENTION?: string;
      PIPELINE_WORKER_COUNT?: string;
      WIKI_FILE?: string;
    }
  }
}
