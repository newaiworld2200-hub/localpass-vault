import { invoke } from "@tauri-apps/api/core";

export type Category = "bank" | "web" | "personal";
export type ViewMode = "vault" | "tags" | "settings";

export type VaultStatus = {
  initialized: boolean;
  unlocked: boolean;
};

export type SecuritySettings = {
  auto_lock_minutes: number;
  clipboard_clear_seconds: number;
};

export type IdentityTag = {
  id: number;
  name: string;
  color: string;
  description?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type RecordSummary = {
  id: number;
  category: Category;
  title: string;
  subtitle: string;
  login_url?: string | null;
  tags: IdentityTag[];
  created_at?: string;
  updated_at: string;
};

export type BankDetail = {
  bank_name: string;
  branch_name?: string | null;
  user_code: string;
  password: string;
  transaction_password?: string | null;
  account_suffix?: string | null;
  login_url?: string | null;
  notes?: string | null;
};

export type WebDetail = {
  platform_name: string;
  login_url?: string | null;
  username: string;
  password?: string | null;
  login_method?: string | null;
  recovery_email?: string | null;
  notes?: string | null;
};

export type PersonalDetail = {
  name: string;
  secret_type: string;
  secret_value: string;
  location?: string | null;
  notes?: string | null;
};

export type RecordDetail = {
  id: number;
  category: Category;
  title: string;
  tags: IdentityTag[];
  bank?: BankDetail | null;
  web?: WebDetail | null;
  personal?: PersonalDetail | null;
  created_at?: string;
  updated_at?: string;
};

type MockStore = {
  initialized: boolean;
  unlocked: boolean;
  passwordHint: string;
  settings: SecuritySettings;
  tags: IdentityTag[];
  records: RecordDetail[];
};

const isTauri = () =>
  typeof window !== "undefined" &&
  (Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) ||
    Boolean((window as unknown as { __TAURI__?: unknown }).__TAURI__));

const now = () => new Date().toISOString();
const mockMode = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("mock");

const mockStore: MockStore = {
  initialized: mockMode !== "new",
  unlocked: mockMode === "unlocked",
  passwordHint: "例如：第一台筆電常用的那句提醒，不要寫出真正密碼。",
  settings: {
    auto_lock_minutes: 10,
    clipboard_clear_seconds: 30,
  },
  tags: [
    tag(1, "個人", "#16a34a", "個人常用身份"),
    tag(2, "家庭", "#f97316", "家庭與生活相關"),
    tag(3, "財務", "#0f9f9a", "銀行與財務"),
    tag(4, "正式環境", "#2563eb", "正式服務或環境"),
    tag(5, "測試帳號", "#64748b", "測試用途"),
  ],
  records: [],
};

mockStore.records = [
  {
    id: 1,
    category: "bank",
    title: "國泰世華銀行",
    tags: [mockStore.tags[0], mockStore.tags[2]],
    bank: {
      bank_name: "國泰世華銀行",
      branch_name: "中山分行",
      user_code: "jacky.chen",
      password: "Cathy2026!demo",
      transaction_password: "889912",
      account_suffix: "12345",
      login_url: "https://www.cathaybk.com.tw",
      notes: "主要帳戶，用於薪資轉帳與日常消費。",
    },
    created_at: "2026-04-12T14:32:00+08:00",
    updated_at: "2026-06-17T10:15:00+08:00",
  },
  {
    id: 2,
    category: "web",
    title: "Google",
    tags: [mockStore.tags[0], mockStore.tags[3]],
    web: {
      platform_name: "Google",
      login_url: "https://accounts.google.com",
      username: "demo@example.com",
      password: "Google!demo2026",
      login_method: "Email",
      recovery_email: "backup@example.com",
      notes: "正式環境使用，啟用雙因素驗證。",
    },
    created_at: "2026-05-01T09:00:00+08:00",
    updated_at: "2026-06-17T09:42:00+08:00",
  },
  {
    id: 3,
    category: "personal",
    title: "家用 Wi-Fi",
    tags: [mockStore.tags[1], mockStore.tags[0]],
    personal: {
      name: "家用 Wi-Fi",
      secret_type: "Wi-Fi",
      secret_value: "HomeWifi-2026!",
      location: "客廳路由器",
      notes: "給家人使用的主要網路。",
    },
    created_at: "2026-05-20T20:00:00+08:00",
    updated_at: "2026-06-16T19:30:00+08:00",
  },
];

function tag(id: number, name: string, color: string, description: string): IdentityTag {
  return { id, name, color, description, created_at: now(), updated_at: now() };
}

export async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauri()) {
    return invoke<T>(command, args);
  }
  return mockInvoke(command, args) as T;
}

async function mockInvoke(command: string, args: Record<string, unknown> = {}) {
  await new Promise((resolve) => window.setTimeout(resolve, 80));
  switch (command) {
    case "get_vault_status":
      return { initialized: mockStore.initialized, unlocked: mockStore.unlocked };
    case "create_vault":
      mockStore.initialized = true;
      mockStore.unlocked = true;
      mockStore.passwordHint = String(args.passwordHint || "");
      return null;
    case "get_password_hint":
      return mockStore.passwordHint || null;
    case "unlock_vault":
      if (args.masterPassword !== "wrong") {
        mockStore.unlocked = true;
        return null;
      }
      throw new Error("主密碼錯誤，無法解鎖密碼庫。");
    case "lock_vault":
      mockStore.unlocked = false;
      return null;
    case "get_security_settings":
      return { ...mockStore.settings };
    case "update_security_settings":
      mockStore.settings = {
        auto_lock_minutes: Number(args.input && (args.input as SecuritySettings).auto_lock_minutes) || 10,
        clipboard_clear_seconds: Number(args.input && (args.input as SecuritySettings).clipboard_clear_seconds) || 30,
      };
      return { ...mockStore.settings };
    case "start_uninstall":
      throw new Error("解除安裝功能需在 Windows 安裝版中使用。");
    case "list_tags":
      return [...mockStore.tags].sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
    case "create_tag": {
      const input = args.input as Partial<IdentityTag>;
      const next = tag(Date.now(), input.name || "新標籤", input.color || "#2563eb", input.description || "");
      mockStore.tags.push(next);
      return next;
    }
    case "update_tag": {
      const input = args.input as Partial<IdentityTag>;
      const id = Number(args.id);
      const current = mockStore.tags.find((item) => item.id === id);
      if (!current) throw new Error("找不到標籤。");
      current.name = input.name || current.name;
      current.color = input.color || current.color;
      current.description = input.description ?? current.description;
      current.updated_at = now();
      return current;
    }
    case "delete_tag": {
      const id = Number(args.id);
      mockStore.tags = mockStore.tags.filter((item) => item.id !== id);
      mockStore.records.forEach((record) => {
        record.tags = record.tags.filter((item) => item.id !== id);
      });
      return null;
    }
    case "list_records": {
      const query = String(args.query || "").toLowerCase();
      const category = String(args.category || "all");
      const tagId = args.tagId ? Number(args.tagId) : null;
      return mockStore.records
        .map(toSummary)
        .filter((record) => category === "all" || record.category === category)
        .filter((record) => !tagId || record.tags.some((item) => item.id === tagId))
        .filter((record) => {
          if (!query) return true;
          return `${record.title} ${record.subtitle} ${record.login_url || ""} ${record.tags.map((item) => item.name).join(" ")}`
            .toLowerCase()
            .includes(query);
        })
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    }
    case "get_record":
      return structuredClone(mockStore.records.find((record) => record.id === Number(args.id)));
    case "create_record": {
      const input = args.input as RecordInputPayload;
      const detail = payloadToDetail(Date.now(), input);
      mockStore.records.unshift(detail);
      return detail.id;
    }
    case "update_record": {
      const id = Number(args.id);
      const input = args.input as RecordInputPayload;
      const index = mockStore.records.findIndex((record) => record.id === id);
      if (index < 0) throw new Error("找不到紀錄。");
      mockStore.records[index] = payloadToDetail(id, input, mockStore.records[index]);
      return null;
    }
    case "delete_record":
      mockStore.records = mockStore.records.filter((record) => record.id !== Number(args.id));
      return null;
    case "get_copy_value": {
      const record = mockStore.records.find((item) => item.id === Number(args.id));
      if (!record) throw new Error("找不到紀錄。");
      const kind = args.kind;
      if (record.bank) return kind === "account" ? record.bank.user_code : record.bank.password;
      if (record.web) return kind === "account" ? record.web.username : record.web.password || "";
      if (record.personal) return kind === "account" ? record.personal.name : record.personal.secret_value;
      return "";
    }
    case "open_login_url":
      window.open(String(args.url), "_blank", "noopener,noreferrer");
      return null;
    default:
      throw new Error(`Mock command not implemented: ${command}`);
  }
}

function toSummary(record: RecordDetail): RecordSummary {
  return {
    id: record.id,
    category: record.category,
    title: record.title,
    subtitle:
      record.bank?.branch_name ||
      record.web?.login_method ||
      record.personal?.secret_type ||
      "",
    login_url: record.bank?.login_url || record.web?.login_url || null,
    tags: record.tags,
    created_at: record.created_at,
    updated_at: record.updated_at || now(),
  };
}

type RecordInputPayload = {
  category: Category;
  tag_ids: number[];
  bank?: Record<string, unknown> | null;
  web?: Record<string, unknown> | null;
  personal?: Record<string, unknown> | null;
};

function payloadToDetail(id: number, input: RecordInputPayload, old?: RecordDetail): RecordDetail {
  const selectedTags = mockStore.tags.filter((tagItem) => input.tag_ids.includes(tagItem.id));
  const base = {
    id,
    category: input.category,
    tags: selectedTags,
    created_at: old?.created_at || now(),
    updated_at: now(),
  };
  if (input.category === "bank") {
    const bank = input.bank as Record<string, { value?: string; preserve?: boolean } | string | null>;
    const detail: BankDetail = {
      bank_name: String(bank.bank_name || ""),
      branch_name: String(bank.branch_name || ""),
      user_code: getSecret(bank.user_code, old?.bank?.user_code),
      password: getSecret(bank.password, old?.bank?.password),
      transaction_password: getSecret(bank.transaction_password, old?.bank?.transaction_password),
      account_suffix: getSecret(bank.account_suffix, old?.bank?.account_suffix),
      login_url: String(bank.login_url || ""),
      notes: getSecret(bank.notes, old?.bank?.notes),
    };
    return { ...base, title: detail.bank_name, bank: detail } as RecordDetail;
  }
  if (input.category === "web") {
    const web = input.web as Record<string, { value?: string; preserve?: boolean } | string | null>;
    const detail: WebDetail = {
      platform_name: String(web.platform_name || ""),
      login_url: String(web.login_url || ""),
      username: getSecret(web.username, old?.web?.username),
      password: getSecret(web.password, old?.web?.password),
      login_method: String(web.login_method || ""),
      recovery_email: getSecret(web.recovery_email, old?.web?.recovery_email),
      notes: getSecret(web.notes, old?.web?.notes),
    };
    return { ...base, title: detail.platform_name, web: detail } as RecordDetail;
  }
  const personal = input.personal as Record<string, { value?: string; preserve?: boolean } | string | null>;
  const detail: PersonalDetail = {
    name: String(personal.name || ""),
    secret_type: String(personal.secret_type || ""),
    secret_value: getSecret(personal.secret_value, old?.personal?.secret_value),
    location: getSecret(personal.location, old?.personal?.location),
    notes: getSecret(personal.notes, old?.personal?.notes),
  };
  return { ...base, title: detail.name, personal: detail } as RecordDetail;
}

function getSecret(input: unknown, oldValue: string | null | undefined = "") {
  if (typeof input === "object" && input && "preserve" in input && (input as { preserve?: boolean }).preserve) {
    return oldValue || "";
  }
  if (typeof input === "object" && input && "value" in input) {
    return String((input as { value?: string }).value || "");
  }
  return String(input || "");
}
