/** Default site config returned when no database is configured / seeded yet. */
export const defaultSiteConfig = {
  id: 1,
  nationName: '虛境民主共和國',
  motto: 'TODO: 待填寫國家格言',
  intro: 'TODO: 待填寫國家簡介。虛境民主共和國（Veridia）官方網站。',
  foundedDate: null,
  discordInviteUrl: null,
  wikiUrl: null,
  discordChannelId: null,
  discordSupportUrl: null,
} as const;

/** Allowed category / status values, enforced with Zod at the API layer. */
export const announcementCategories = ['公告', '政策', '活動', '外交', '其他'] as const;
export const symbolCategories = ['國旗', '國徽', '其他'] as const;
export const submissionStatuses = ['待審核', '審核中', '已通過', '已駁回'] as const;
