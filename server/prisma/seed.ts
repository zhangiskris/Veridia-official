import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

type FormField = {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'select' | 'date' | 'email' | 'url' | 'number';
  required: boolean;
  placeholder?: string;
  options?: string[];
  helpText?: string;
};

type FormSeed = {
  title: string;
  slug: string;
  english: string;
  category: string;
  description: string;
  intro: string;
  nameField: string;
  discordField: string;
  sortOrder: number;
  fields: FormField[];
};

const formTemplates: FormSeed[] = [
  {
    title: '公民申請',
    slug: 'citizen',
    english: 'Citizenship Application',
    category: '公民事務',
    description: '申請成為虛境民主共和國公民。',
    intro: '請填寫以下資料，審核結果將透過 Discord 通知。',
    nameField: '申請人姓名',
    discordField: 'Discord 帳號',
    sortOrder: 1,
    fields: [
      { key: 'displayName', label: '希望使用的名稱', type: 'text', required: true, placeholder: '例如：林小明' },
      { key: 'reason', label: '申請原因', type: 'textarea', required: true, placeholder: '請簡述你想加入的原因' },
      { key: 'interests', label: '興趣與專長', type: 'textarea', required: false, placeholder: '例如：程式、設計、寫作' },
      { key: 'referrer', label: '推薦人（選填）', type: 'text', required: false, placeholder: '推薦你的公民名稱或 Discord 帳號' },
      { key: 'agreement', label: '是否同意遵守國家法規與社群規範', type: 'select', required: true, options: ['同意', '不同意'] },
    ],
  },
  {
    title: '國籍申請',
    slug: 'nationality',
    english: 'Nationality Application',
    category: '公民事務',
    description: '申請取得或變更虛境民主共和國國籍。',
    intro: '請填寫以下資料，審核結果將透過 Discord 通知。',
    nameField: '申請人姓名',
    discordField: 'Discord 帳號',
    sortOrder: 2,
    fields: [
      { key: 'currentNationality', label: '目前國籍', type: 'text', required: true, placeholder: '例如：無 / 其他微國家名稱' },
      { key: 'applicationType', label: '申請類型', type: 'select', required: true, options: ['首次取得國籍', '雙重國籍', '變更國籍', '回復國籍'] },
      { key: 'reason', label: '申請原因', type: 'textarea', required: true, placeholder: '請簡述申請國籍的原因' },
      { key: 'residence', label: '主要活動地點', type: 'text', required: false, placeholder: '例如：Discord 社群' },
    ],
  },
  {
    title: '外交建交申請',
    slug: 'diplomacy',
    english: 'Diplomatic Relations Application',
    category: '外交事務',
    description: '其他國家或組織申請與虛境民主共和國建立外交關係。',
    intro: '請由該國外交代表填寫，後續將由外交單位聯繫。',
    nameField: '代表人姓名',
    discordField: '代表人 Discord 帳號',
    sortOrder: 3,
    fields: [
      { key: 'countryName', label: '國家／組織名稱', type: 'text', required: true, placeholder: '例如：○○共和國' },
      { key: 'countryType', label: '類型', type: 'select', required: true, options: ['微國家', '組織', '其他'] },
      { key: 'website', label: '官方網站或社群連結', type: 'url', required: false, placeholder: 'https://' },
      { key: 'relationType', label: '希望建立的關係', type: 'select', required: true, options: ['正式建交', '互設代表處', '友好合作', '其他'] },
      { key: 'message', label: '建交說明', type: 'textarea', required: true, placeholder: '請簡述貴國與合作構想' },
    ],
  },
  {
    title: '護照申請',
    slug: 'passport',
    english: 'Passport Application',
    category: '公民事務',
    description: '公民申請核發虛境民主共和國護照。',
    intro: '限已取得公民身分者申請，資料僅供製發護照使用。',
    nameField: '護照姓名',
    discordField: 'Discord 帳號',
    sortOrder: 4,
    fields: [
      { key: 'englishName', label: '英文姓名', type: 'text', required: true, placeholder: '例如：LIN, XIAO-MING' },
      { key: 'birthDate', label: '出生日期', type: 'date', required: true },
      { key: 'birthPlace', label: '出生地', type: 'text', required: false, placeholder: '例如：台北' },
      { key: 'passportType', label: '護照類型', type: 'select', required: true, options: ['普通護照', '公務護照', '外交護照'] },
      { key: 'note', label: '備註', type: 'textarea', required: false, placeholder: '其他需要註明的事項' },
    ],
  },
  {
    title: '官員任職申請',
    slug: 'official',
    english: 'Official Appointment Application',
    category: '人事事務',
    description: '申請擔任政府部門或機關職務。',
    intro: '請填寫希望任職的單位與相關經驗。',
    nameField: '申請人姓名',
    discordField: 'Discord 帳號',
    sortOrder: 5,
    fields: [
      { key: 'department', label: '希望任職單位', type: 'text', required: true, placeholder: '例如：外交部' },
      { key: 'position', label: '希望職務', type: 'text', required: true, placeholder: '例如：外交官' },
      { key: 'experience', label: '相關經驗', type: 'textarea', required: true, placeholder: '請簡述過去的經驗與成果' },
      { key: 'availability', label: '每週可投入時間', type: 'select', required: true, options: ['1 小時以下', '1–3 小時', '3–5 小時', '5 小時以上'] },
      { key: 'plan', label: '任職構想', type: 'textarea', required: false, placeholder: '上任後希望推動的事項' },
    ],
  },
  {
    title: '意見陳情',
    slug: 'feedback',
    english: 'Feedback & Petition',
    category: '陳情',
    description: '向政府提出意見、建議或陳情。',
    intro: '歡迎提出任何建議，我們會盡快回覆。',
    nameField: '陳情人姓名',
    discordField: 'Discord 帳號',
    sortOrder: 6,
    fields: [
      { key: 'subject', label: '主旨', type: 'text', required: true, placeholder: '請用一句話說明' },
      { key: 'category', label: '陳情類別', type: 'select', required: true, options: ['政策建議', '服務申訴', '網站問題', '其他'] },
      { key: 'content', label: '陳情內容', type: 'textarea', required: true, placeholder: '請詳細說明你的意見' },
      { key: 'expectedReply', label: '希望的回覆方式', type: 'select', required: false, options: ['Discord 私訊', '公開回覆', '不需回覆'] },
    ],
  },
];

async function main(): Promise<void> {
  await prisma.siteConfig.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      nationName: '虛境民主共和國',
      motto: 'TODO: 待填寫國家格言',
      intro: 'TODO: 待填寫國家簡介。虛境民主共和國（Veridia）官方網站。',
    },
  });

  for (const template of formTemplates) {
    const { fields, ...rest } = template;
    await prisma.formTemplate.upsert({
      where: { slug: template.slug },
      update: { ...rest, fields, published: true, standalone: true },
      create: { ...rest, fields, published: true, standalone: true },
    });
  }

  const existingAnnouncement = await prisma.announcement.findFirst({
    where: { documentNo: '虛外字第 1 號' },
  });
  if (!existingAnnouncement) {
    await prisma.announcement.create({
      data: {
        title: '虛境民主共和國官方網站啟用公告（範例）',
        documentNo: '虛外字第 1 號',
        content: '本公告為範例資料。虛境民主共和國官方網站正式啟用，相關資訊將陸續公布於本站。',
        category: '公告',
        pinned: true,
        publisher: 'TODO: 發布人',
        publishingUnit: '外交部',
        announcingUnit: '外交部',
        attachments: [],
      },
    });
  }

  const wikiEntries = [
    {
      title: '虛境民主共和國',
      category: '國家概覽',
      subtitle: 'Veridia',
      summary: 'TODO: 待補充國家概覽（範例條目）。',
      content: 'TODO: 待補充。虛境民主共和國（Veridia）為網路微國家，本條目為範例資料，內容待正式撰寫。',
      sortOrder: 1,
    },
    {
      title: '政府組織',
      category: '政府',
      subtitle: null,
      summary: 'TODO: 待補充政府組織說明（範例條目）。',
      content: 'TODO: 待補充。本條目為範例資料，內容待正式撰寫。',
      sortOrder: 2,
    },
  ];
  for (const entry of wikiEntries) {
    const existing = await prisma.wikiEntry.findFirst({ where: { title: entry.title } });
    if (!existing) {
      await prisma.wikiEntry.create({ data: entry });
    }
  }

  const allies = [
    { countryName: '範例盟國（sample）', visaStatus: '免簽證（範例）', sortOrder: 1 },
  ];
  for (const ally of allies) {
    const existing = await prisma.diplomaticRelation.findFirst({
      where: { countryName: ally.countryName },
    });
    if (!existing) {
      await prisma.diplomaticRelation.create({ data: ally });
    }
  }

  const symbols = [
    {
      name: '國旗（範例）',
      category: '國旗',
      imageUrl: '/symbols/flag-placeholder.svg',
      description: '範例資料，待更換為正式國旗圖片。',
      meaning: 'TODO: 待填寫象徵意義',
      sortOrder: 1,
    },
    {
      name: '國徽（範例）',
      category: '國徽',
      imageUrl: '/symbols/emblem-placeholder.svg',
      description: '範例資料，待更換為正式國徽圖片。',
      meaning: 'TODO: 待填寫象徵意義',
      sortOrder: 2,
    },
  ];
  for (const symbol of symbols) {
    const existing = await prisma.nationalSymbol.findFirst({ where: { name: symbol.name } });
    if (!existing) {
      await prisma.nationalSymbol.create({ data: symbol });
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
