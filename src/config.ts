// Typed rather than `as const`: the flags below are settings, and a literal
// `false` would make every branch on one read as dead code.
export interface Site {
  website: string;
  trailingSlash: "always" | "never" | "ignore";
  author: string;
  profile: string;
  desc: string;
  title: string;
  ogImage: string;
  lightAndDarkMode: boolean;
  postPerPage: number;
  scheduledPostMargin: number;
  showArchives: boolean;
  showBackButton: boolean;
  viewSource: { text: string; url: string };
  dynamicOgImage: boolean;
  dir: "ltr" | "rtl" | "auto";
  lang: string;
  timezone: string;
  githubUsername: string;
}

export const SITE: Readonly<Site> = {
  website: "https://www.bendrucker.me/",
  trailingSlash: "always",
  author: "Ben Drucker",
  profile: "https://www.bendrucker.me/",
  desc: "Programmer, photographer, cyclist.",
  title: "Ben Drucker",
  ogImage: "ben-drucker-sq.png",
  lightAndDarkMode: true,
  postPerPage: 10,
  scheduledPostMargin: 15 * 60 * 1000, // 15 minutes
  showArchives: true,
  showBackButton: true, // show back button in post detail
  viewSource: {
    text: "View Source",
    url: "https://github.com/bendrucker/bendrucker.me/blob/HEAD/",
  },
  dynamicOgImage: false,
  dir: "ltr", // "rtl" | "auto"
  lang: "en", // html lang code. Set this empty and default will be "en"
  timezone: "America/Los_Angeles", // Default global timezone (IANA format) https://en.wikipedia.org/wiki/List_of_tz_database_time_zones
  githubUsername: "bendrucker",
};
