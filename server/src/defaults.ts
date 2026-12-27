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
  anthemTitle: '自由之風的吹拂',
  anthemAltTitle: '頌我那繁星照耀之土地',
  anthemUrl:
    'https://www.micropedia.site/images/c/c6/%E8%99%9B%E5%A2%83%E6%B0%91%E4%B8%BB%E5%85%B1%E5%92%8C%E5%9C%8B%E5%9C%8B%E6%AD%8C.mp3',
} as const;

/** Allowed category / status values, enforced with Zod at the API layer. */
export const announcementCategories = ['公告', '政策', '活動', '外交', '建交', '其他'] as const;
export const symbolCategories = ['國旗', '國徽', '其他'] as const;
export const submissionStatuses = ['待審核', '審核中', '已通過', '已駁回'] as const;
