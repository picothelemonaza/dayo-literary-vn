import { workspaceStorage as localStorage } from './localDb.js';
import React, { useState, useEffect, useMemo } from 'react';
import {
  Key,
  Layers,
  Zap,
  ExternalLink,
  Plus,
  Trash2,
  Check,
  RotateCw,
  Eye,
  EyeOff,
  AlertCircle,
  FileText,
  Sliders,
  Search,
  Sparkles,
  Clipboard,
  Copy,
} from 'lucide-react';
import { UserProfileData, ApiKeyItem, ApiProviderType } from './types';
import { SUPPORTED_PROVIDERS, ProviderMeta, STALI_REQUESTED_MODELS } from './presets';

interface ApiProviderKeyManagerProps {
  userProfile: UserProfileData;
  onChangeProfile: (updated: UserProfileData) => void;
  compactMode?: boolean;
}

interface LiveModelItem {
  id: string;
  name: string;
  description?: string;
  isFree?: boolean;
  contextLength?: number;
}

export const ApiProviderKeyManager: React.FC<ApiProviderKeyManagerProps> = ({
  userProfile,
  onChangeProfile,
  compactMode = false,
}) => {
  const currentProvider = (userProfile.aiConfig.provider || 'gemini') as ApiProviderType;
  const currentProviderMeta =
    SUPPORTED_PROVIDERS.find((p) => p.id === currentProvider) || SUPPORTED_PROVIDERS[0];

  const pool = Array.isArray(userProfile.aiConfig.apiKeysPool)
    ? userProfile.aiConfig.apiKeysPool
    : [];

  // Lọc key của provider hiện tại
  const providerKeys = pool.filter(
    (k) => !k.provider || k.provider === currentProvider
  );

  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);
  const [isBatchOpen, setIsBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState('');

  // Trạng thái hiện/ẩn và copy từng key
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>({});
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);
  const [showActiveKey, setShowActiveKey] = useState(false);
  const [copiedActiveKey, setCopiedActiveKey] = useState(false);

  // Xác định active key thực tế đang hoạt động
  const fallbackStandaloneKey = useMemo(() => {
    if (typeof window === 'undefined') return '';
    if (currentProvider === 'gemini') {
      return localStorage.getItem('dayo_user_gemini_api_key') || '';
    }
    return '';
  }, [currentProvider]);

  const effectiveActiveKey = (userProfile.aiConfig.apiKey || '').trim() || fallbackStandaloneKey.trim();

  const isEffectiveKeyInPool = useMemo(() => {
    if (!effectiveActiveKey) return true;
    return providerKeys.some((k) => k.key.trim() === effectiveActiveKey);
  }, [effectiveActiveKey, providerKeys]);

  // Trạng thái Fetch Live Models Realtime
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [fetchModelError, setFetchModelError] = useState<string | null>(null);
  const [onlyFreeFilter, setOnlyFreeFilter] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(`dayo_only_free_filter_${currentProvider}`);
      if (saved !== null) return saved === 'true';
    } catch {}
    return false;
  });
  const [searchModelQuery, setSearchModelQuery] = useState('');

  // Cache danh sách model theo provider (Version v5)
  const CACHE_KEY_PREFIX = 'dayo_models_cache_v5_';

  const [liveModels, setLiveModels] = useState<LiveModelItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      // Dọn sạch toàn bộ cache cũ rác
      localStorage.removeItem('dayo_models_cache_stali');
      localStorage.removeItem('dayo_models_cache_v2_stali');
      localStorage.removeItem('dayo_models_cache_v3_stali');
      localStorage.removeItem('dayo_models_cache_v4_stali');

      if (currentProvider === 'stali') {
        // Stali luôn ưu tiên dùng danh sách 37 model chuẩn hóa
        return currentProviderMeta.models.map((m) => ({
          id: m.id,
          name: m.label,
          isFree: Boolean(m.freeNotice),
        }));
      }

      const cached = localStorage.getItem(`${CACHE_KEY_PREFIX}${currentProvider}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Lỗi đọc cache model:', e);
    }
    // Fallback sang danh sách có sẵn
    return currentProviderMeta.models.map((m) => ({
      id: m.id,
      name: m.label,
      isFree: Boolean(m.freeNotice),
    }));
  });

  // Khi người dùng chuyển provider: cập nhật cache tương ứng
  useEffect(() => {
    setSearchModelQuery('');
    setFetchModelError(null);
    try {
      const savedFilter = localStorage.getItem(`dayo_only_free_filter_${currentProvider}`);
      setOnlyFreeFilter(savedFilter !== null ? savedFilter === 'true' : false);
    } catch {
      setOnlyFreeFilter(false);
    }

    try {
      localStorage.removeItem('dayo_models_cache_stali');
      if (currentProvider === 'stali') {
        setLiveModels(
          currentProviderMeta.models.map((m) => ({
            id: m.id,
            name: m.label,
            isFree: Boolean(m.freeNotice),
          }))
        );
        return;
      }

      const cached = localStorage.getItem(`${CACHE_KEY_PREFIX}${currentProvider}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setLiveModels(parsed);
          return;
        }
      }
    } catch (e) {
      console.warn('Lỗi đọc cache model:', e);
    }

    setLiveModels(
      currentProviderMeta.models.map((m) => ({
        id: m.id,
        name: m.label,
        isFree: Boolean(m.freeNotice),
      }))
    );
  }, [currentProvider]);

  const handleFetchRealtimeModels = async () => {
    if (isFetchingModels) return;
    setIsFetchingModels(true);
    setFetchModelError(null);

    const activeKey =
      userProfile.aiConfig.apiKey || providerKeys[0]?.key || '';

    try {
      const resp = await fetch('/api/models/fetch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: currentProvider,
          apiKey: activeKey,
          customBaseUrl: userProfile.aiConfig.customBaseUrl,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Lỗi nạp danh sách mô hình từ máy chủ');
      }

      if (Array.isArray(data.models) && data.models.length > 0) {
        setLiveModels(data.models);
        try {
          localStorage.setItem(
            `${CACHE_KEY_PREFIX}${currentProvider}`,
            JSON.stringify(data.models)
          );
        } catch (e) {
          console.warn('Không thể lưu cache model vào localStorage', e);
        }
      } else {
        setFetchModelError('Không tìm thấy mô hình nào từ nhà cung cấp này.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFetchModelError(msg);
    } finally {
      setIsFetchingModels(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          setNewKey(text.trim());
        }
      }
    } catch (e) {
      console.warn('Không thể đọc clipboard:', e);
    }
  };

  const maskKey = (key: string) => {
    if (!key) return '';
    if (key.length <= 10) return '••••••••';
    return `${key.slice(0, 6)}••••${key.slice(-4)}`;
  };

  const handleToggleRevealKey = (id: string) => {
    setRevealedKeyIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleCopyKey = async (id: string, keyVal: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(keyVal);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = keyVal;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopiedKeyId(id);
      setTimeout(() => setCopiedKeyId(null), 2000);
    } catch (err) {
      console.warn('Lỗi copy clipboard:', err);
    }
  };

  const handleCopyActiveKey = async (keyVal: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(keyVal);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = keyVal;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopiedActiveKey(true);
      setTimeout(() => setCopiedActiveKey(false), 2000);
    } catch (err) {
      console.warn('Lỗi copy clipboard:', err);
    }
  };

  const handleAddStandaloneKeyToPool = () => {
    if (!effectiveActiveKey) return;
    const newItem: ApiKeyItem = {
      id: `key_${Date.now()}_legacy`,
      provider: currentProvider,
      key: effectiveActiveKey,
      label: `${currentProviderMeta.name} (Key cũ)`,
      isActive: true,
      status: 'active',
      lastUsed: Date.now(),
    };
    const newPool = [...pool, newItem];
    const updatedProfile: UserProfileData = {
      ...userProfile,
      aiConfig: {
        ...userProfile.aiConfig,
        apiKey: effectiveActiveKey,
        apiKeysPool: newPool,
      },
    };
    localStorage.setItem('dayo_api_keys_pool', JSON.stringify(newPool));
    onChangeProfile(updatedProfile);
  };

  const handleSelectProvider = (provId: ApiProviderType) => {
    const meta = SUPPORTED_PROVIDERS.find((p) => p.id === provId);
    const existingKeyForProv = pool.find(
      (k) => k.provider === provId && k.isActive !== false
    );

    let savedModelForProv = '';
    try {
      savedModelForProv = localStorage.getItem(`dayo_ai_model_${provId}`) || '';
    } catch {}
    const defaultModel = savedModelForProv || meta?.models[0]?.id || 'gemini-3.8-flash';

    try {
      localStorage.setItem('dayo_ai_provider', provId);
      localStorage.setItem('dayo_ai_model', defaultModel);
      localStorage.setItem(`dayo_ai_model_${provId}`, defaultModel);
    } catch {}

    const updatedProfile: UserProfileData = {
      ...userProfile,
      aiConfig: {
        ...userProfile.aiConfig,
        provider: provId,
        apiKey: existingKeyForProv ? existingKeyForProv.key : (provId === 'gemini' ? userProfile.aiConfig.apiKey : ''),
        model: defaultModel,
        customBaseUrl: meta?.defaultBaseUrl || userProfile.aiConfig.customBaseUrl,
      },
    };
    onChangeProfile(updatedProfile);
  };

  const handleAddKey = () => {
    const cleanKey = newKey.trim();
    if (!cleanKey) return;

    const newItem: ApiKeyItem = {
      id: `key_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      provider: currentProvider,
      key: cleanKey,
      label: newLabel.trim() || `Key #${providerKeys.length + 1}`,
      isActive: true,
      status: 'active',
      lastUsed: Date.now(),
    };

    const newPool = [...pool, newItem];

    // Tự động set làm key chính nếu chưa có key chính
    const shouldSetPrimary = !userProfile.aiConfig.apiKey || providerKeys.length === 0;

    const updatedProfile: UserProfileData = {
      ...userProfile,
      aiConfig: {
        ...userProfile.aiConfig,
        apiKey: shouldSetPrimary ? cleanKey : userProfile.aiConfig.apiKey,
        apiKeysPool: newPool,
      },
    };

    if (currentProvider === 'gemini') {
      localStorage.setItem('dayo_user_gemini_api_key', shouldSetPrimary ? cleanKey : (userProfile.aiConfig.apiKey || cleanKey));
    }
    localStorage.setItem('dayo_api_keys_pool', JSON.stringify(newPool));

    onChangeProfile(updatedProfile);
    setNewKey('');
    setNewLabel('');
  };

  const handleBatchImport = () => {
    const lines = batchText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 5);

    if (lines.length === 0) return;

    let indexCount = providerKeys.length;
    const newItems: ApiKeyItem[] = lines.map((k) => {
      indexCount++;
      return {
        id: `key_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        provider: currentProvider,
        key: k,
        label: `Key #${indexCount}`,
        isActive: true,
        status: 'active',
        lastUsed: Date.now(),
      };
    });

    const newPool = [...pool, ...newItems];
    const updatedProfile: UserProfileData = {
      ...userProfile,
      aiConfig: {
        ...userProfile.aiConfig,
        apiKey: userProfile.aiConfig.apiKey || newItems[0]?.key || '',
        apiKeysPool: newPool,
      },
    };

    localStorage.setItem('dayo_api_keys_pool', JSON.stringify(newPool));
    onChangeProfile(updatedProfile);
    setBatchText('');
    setIsBatchOpen(false);
  };

  const handleRemoveKey = (keyId: string) => {
    const keyToRemove = pool.find((k) => k.id === keyId);
    const newPool = pool.filter((k) => k.id !== keyId);

    let nextApiKey = userProfile.aiConfig.apiKey;
    if (keyToRemove && keyToRemove.key === userProfile.aiConfig.apiKey) {
      const remainingForProv = newPool.filter(
        (k) => (!k.provider || k.provider === currentProvider) && k.isActive !== false
      );
      nextApiKey = remainingForProv[0]?.key || '';
    }

    const updatedProfile: UserProfileData = {
      ...userProfile,
      aiConfig: {
        ...userProfile.aiConfig,
        apiKey: nextApiKey,
        apiKeysPool: newPool,
      },
    };

    if (currentProvider === 'gemini') {
      localStorage.setItem('dayo_user_gemini_api_key', nextApiKey || '');
    }
    localStorage.setItem('dayo_api_keys_pool', JSON.stringify(newPool));
    onChangeProfile(updatedProfile);
  };

  const handleSelectPrimary = (keyVal: string) => {
    const updatedProfile: UserProfileData = {
      ...userProfile,
      aiConfig: {
        ...userProfile.aiConfig,
        apiKey: keyVal,
      },
    };
    if (currentProvider === 'gemini') {
      localStorage.setItem('dayo_user_gemini_api_key', keyVal);
    }
    onChangeProfile(updatedProfile);
  };

  const handleToggleKeyActive = (keyId: string) => {
    const newPool = pool.map((k) => {
      if (k.id === keyId) {
        return { ...k, isActive: k.isActive === false ? true : false };
      }
      return k;
    });

    const updatedProfile: UserProfileData = {
      ...userProfile,
      aiConfig: {
        ...userProfile.aiConfig,
        apiKeysPool: newPool,
      },
    };
    localStorage.setItem('dayo_api_keys_pool', JSON.stringify(newPool));
    onChangeProfile(updatedProfile);
  };

  const handleToggleAutoRotate = () => {
    const nextVal = userProfile.aiConfig.autoRotateKeys === false ? true : false;
    const updatedProfile: UserProfileData = {
      ...userProfile,
      aiConfig: {
        ...userProfile.aiConfig,
        autoRotateKeys: nextVal,
      },
    };
    localStorage.setItem('dayo_auto_rotate_keys', String(nextVal));
    onChangeProfile(updatedProfile);
  };

  // Lọc model theo checkbox Free và ô Search
  const filteredModels = useMemo(() => {
    return liveModels.filter((m) => {
      if (onlyFreeFilter && !m.isFree) return false;
      if (searchModelQuery.trim()) {
        const q = searchModelQuery.toLowerCase().trim();
        return m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q);
      }
      return true;
    });
  }, [liveModels, onlyFreeFilter, searchModelQuery]);

  const freeCount = useMemo(() => {
    return liveModels.filter((m) => m.isFree).length;
  }, [liveModels]);

  return (
    <div className="space-y-4 text-xs">
      {/* 1. Chọn Nhà Cung Cấp AI (Providers) */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="font-semibold text-[#6E4253] dark:text-[#F4C2D7] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#C96990]" />
            <span>Nhà cung cấp AI (Provider)</span>
          </label>
          <a
            href={currentProviderMeta.keyUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-medium text-[#C96990] dark:text-[#F2A7C6] hover:underline flex items-center gap-1"
            title={`Lấy key miễn phí từ ${currentProviderMeta.name}`}
          >
            <span>Lấy key {currentProviderMeta.name}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className={`grid ${compactMode ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'} gap-2`}>
          {SUPPORTED_PROVIDERS.map((p) => {
            const isSelected = p.id === currentProvider;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectProvider(p.id)}
                className={`p-2.5 rounded-2xl border text-left transition-all relative overflow-hidden cursor-pointer ${
                  isSelected
                    ? 'border-[#E58BB1] bg-[#FFEAF3]/70 dark:bg-[#5C2E46]/40 shadow-xs'
                    : 'border-[#F5C6DA]/70 dark:border-[#523042] bg-white/70 dark:bg-white/5 hover:bg-[#FFF5F9] dark:hover:bg-white/10'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7] text-xs break-words whitespace-normal">
                    {p.name}
                  </span>
                  {isSelected && (
                    <span className="w-2 h-2 rounded-full bg-[#E58BB1] animate-pulse" />
                  )}
                </div>
                <span className="inline-block px-1.5 py-0.5 rounded-md text-[9px] font-medium bg-[#FFD9E8] dark:bg-[#4A2538] text-[#8C4362] dark:text-[#F9C2D7]">
                  {p.badge}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-[#8C536B] dark:text-[#D1A6B8] mt-1.5 leading-relaxed bg-[#FFF2F7] dark:bg-[#381F2C]/50 p-2.5 rounded-xl border border-[#FCD6E5] dark:border-[#593046]">
          {currentProviderMeta.description}
        </p>
      </div>

      {/* 2. Custom Base URL (nếu chọn custom_openai) */}
      {currentProvider === 'custom_openai' && (
        <div className="space-y-1 bg-white/60 dark:bg-white/5 p-3 rounded-2xl border border-[#F5C6DA] dark:border-[#523042]">
          <label className="block font-semibold text-[#6E4253] dark:text-[#F4C2D7]">
            Base Endpoint URL (OpenAI-compatible)
          </label>
          <input
            type="text"
            placeholder="VD: http://localhost:11434/v1 hoặc https://api.openai.com/v1"
            value={userProfile.aiConfig.customBaseUrl || ''}
            onChange={(e) => {
              const val = e.target.value.trim();
              onChangeProfile({
                ...userProfile,
                aiConfig: { ...userProfile.aiConfig, customBaseUrl: val },
              });
            }}
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1E1219] border border-[#F5C6DA] dark:border-[#523042] font-mono text-xs"
          />
        </div>
      )}

      {/* 3. Mô hình AI (Model) với Tính Năng Cập Nhật Realtime */}
      <div className="p-3.5 rounded-2xl bg-white/80 dark:bg-[#20121A] border border-[#F5C6DA] dark:border-[#523042] space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#C96990]" />
            <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7]">
              Mô hình ({filteredModels.length}/{liveModels.length} khả dụng)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Lọc chỉ model Free */}
            {freeCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = !onlyFreeFilter;
                  setOnlyFreeFilter(next);
                  try {
                    localStorage.setItem(`dayo_only_free_filter_${currentProvider}`, String(next));
                  } catch {}
                }}
                className={`px-2 py-1 rounded-xl text-[10px] font-medium transition-colors cursor-pointer border ${
                  onlyFreeFilter
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                    : 'bg-white dark:bg-white/5 border-[#F5C6DA] text-[#8C536B] dark:text-[#CCA0B3]'
                }`}
                title="Chỉ hiển thị các mô hình miễn phí 0$"
              >
                {onlyFreeFilter ? '✓ Đang lọc Free 0$' : 'Lọc Free 0$'}
              </button>
            )}

            {/* Nút Làm Mới Realtime từ Provider */}
            <button
              type="button"
              onClick={handleFetchRealtimeModels}
              disabled={isFetchingModels}
              className="px-2.5 py-1 rounded-xl bg-[#FFEAF3] hover:bg-[#FFDBEB] dark:bg-[#5C2E46] dark:hover:bg-[#6E3653] text-[#8C3F62] dark:text-[#FFB5D5] text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
              title="Gửi yêu cầu tới Provider để lấy danh sách model mới nhất tại thời điểm này"
            >
              <RotateCw className={`w-3 h-3 ${isFetchingModels ? 'animate-spin' : ''}`} />
              <span>{isFetchingModels ? 'Đang tải...' : 'Làm mới realtime'}</span>
            </button>

            {/* Nút Khôi phục Model mặc định */}
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem(`${CACHE_KEY_PREFIX}${currentProvider}`);
                localStorage.removeItem('dayo_models_cache_stali');
                setLiveModels(
                  currentProviderMeta.models.map((m) => ({
                    id: m.id,
                    name: m.label,
                    isFree: Boolean(m.freeNotice),
                  }))
                );
              }}
              className="px-2 py-1 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-white/10 dark:hover:bg-white/20 text-[#5C3A47] dark:text-[#E5C5D3] text-[10px] font-medium transition-colors cursor-pointer"
              title="Khôi phục danh sách model mặc định"
            >
              Đặt lại mẫu
            </button>
          </div>
        </div>

        {fetchModelError && (
          <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px] flex items-start gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{fetchModelError}</span>
          </div>
        )}

        {/* Ô tìm kiếm model nếu danh sách nhiều hơn 6 */}
        {liveModels.length > 6 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#A87289]" />
            <input
              type="text"
              placeholder="Tìm nhanh tên model..."
              value={searchModelQuery}
              onChange={(e) => setSearchModelQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#FFF8FA] dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] text-[11px] text-[#5C3A47] dark:text-white"
            />
          </div>
        )}

        {/* Ô nhập trực tiếp tên Model ID (Hỗ trợ gõ/dán bất kỳ model nào từ Stali hoặc Provider khác) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#8C4F6B] dark:text-[#F4C2D7]">
            <span className="font-semibold">Tên Model ID:</span>
            <span className="text-[10px] text-[#A87289] dark:text-[#D19BB0]">Tự do gõ / dán bất kỳ model nào</span>
          </div>
          <input
            type="text"
            placeholder="VD: claude-3-5-sonnet-20241022, deepseek-chat, gpt-4o, claude-3-opus..."
            value={userProfile.aiConfig.model || ''}
            onChange={(e) => {
              const cleanModel = e.target.value.trim().replace(/^req\//, '');
              try {
                if (cleanModel) {
                  localStorage.setItem('dayo_ai_model', cleanModel);
                  localStorage.setItem(`dayo_ai_model_${currentProvider}`, cleanModel);
                }
              } catch {}
              onChangeProfile({
                ...userProfile,
                aiConfig: {
                  ...userProfile.aiConfig,
                  model: cleanModel,
                },
              });
            }}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#1E1219] border border-[#F5C6DA] dark:border-[#523042] font-mono text-xs text-[#5C3A47] dark:text-white focus:outline-none focus:ring-1 focus:ring-[#E58BB1]"
          />
        </div>

        {/* Dropdown chọn nhanh gợi ý */}
        <div className="space-y-1">
          <span className="text-[10px] text-[#A87289] dark:text-[#D19BB0]">Hoặc chọn nhanh từ danh sách gợi ý:</span>
          <select
            value={userProfile.aiConfig.model || ''}
            onChange={(e) => {
              if (e.target.value) {
                const cleanModel = e.target.value.replace(/^req\//, '');
                try {
                  localStorage.setItem('dayo_ai_model', cleanModel);
                  localStorage.setItem(`dayo_ai_model_${currentProvider}`, cleanModel);
                } catch {}
                onChangeProfile({
                  ...userProfile,
                  aiConfig: {
                    ...userProfile.aiConfig,
                    model: cleanModel,
                  },
                });
              }
            }}
            className="w-full px-3 py-2 rounded-xl bg-[#FFF5F8] dark:bg-[#1E1219] border border-[#F5C6DA] dark:border-[#523042] text-xs text-[#5C3A47] dark:text-white cursor-pointer"
          >
            <option value="">-- Bấm để chọn nhanh model mẫu --</option>
            {userProfile.aiConfig.model &&
              !STALI_REQUESTED_MODELS.some((sm) => sm.id === userProfile.aiConfig.model) &&
              !filteredModels.some((fm) => fm.id === userProfile.aiConfig.model) && (
                <option value={userProfile.aiConfig.model}>
                  {userProfile.aiConfig.model} (Đang chọn)
                </option>
              )}
            <optgroup label="✨ 37 Model Stali / Proxy VN (Đầy Đủ Theo Yêu Cầu)">
              {STALI_REQUESTED_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </optgroup>
            {filteredModels.filter((m) => !STALI_REQUESTED_MODELS.some((sm) => sm.id === m.id)).length > 0 && (
              <optgroup label="🌐 Mô hình Provider / Khác">
                {filteredModels
                  .filter((m) => !STALI_REQUESTED_MODELS.some((sm) => sm.id === m.id))
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name || m.id} {m.isFree ? '(Free 0$)' : ''}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
        </div>
      </div>

      {/* 4. Kho API Key & Tự động xoay vòng (Key Pool Rotation) */}
      <div className="p-3.5 rounded-2xl bg-white/80 dark:bg-[#20121A] border border-[#F5C6DA] dark:border-[#523042] space-y-3">
        {/* Header Kho Key & Toggle Xoay Vòng */}
        <div className="flex items-center justify-between border-b border-[#F5C6DA]/50 dark:border-[#523042]/50 pb-2.5">
          <div className="flex items-center gap-1.5">
            <Key className="w-4 h-4 text-[#C96990]" />
            <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7]">
              Kho API Key ({providerKeys.length} key)
            </span>
          </div>

          {/* Toggle Xoay Key */}
          <button
            type="button"
            onClick={handleToggleAutoRotate}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
              userProfile.aiConfig.autoRotateKeys !== false
                ? 'bg-[#FFE2EE] dark:bg-[#5C2E46] text-[#8C3F62] dark:text-[#FFB5D5]'
                : 'bg-gray-100 dark:bg-white/10 text-gray-500 dark:text-gray-400'
            }`}
            title="Tự động xoay sang key kế tiếp khi chạm giới hạn Rate Limit (429)"
          >
            <RotateCw
              className={`w-3 h-3 ${
                userProfile.aiConfig.autoRotateKeys !== false ? 'animate-spin-slow' : ''
              }`}
            />
            <span>Xoay key khi 429: {userProfile.aiConfig.autoRotateKeys !== false ? 'BẬT' : 'TẮT'}</span>
          </button>
        </div>

        {/* Khối Kiểm tra Key Đang Kích Hoạt (Active Key Inspector) */}
        <div className="p-3 rounded-2xl bg-gradient-to-r from-[#FFF5F9] to-[#FFF9FC] dark:from-[#26131F] dark:to-[#1C0F17] border border-[#F5C6DA] dark:border-[#523042] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[11px] text-[#7A3E56] dark:text-[#F7CADF] flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-[#C96990]" />
              <span>Key đang kích hoạt ({currentProviderMeta.name}):</span>
            </span>
            {effectiveActiveKey ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px]">
                Đang sử dụng
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-semibold text-[10px]">
                Chưa có key
              </span>
            )}
          </div>

          {effectiveActiveKey ? (
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/90 dark:bg-black/30 border border-[#F5C6DA]/80 dark:border-[#523042]">
              <span
                onClick={() => setShowActiveKey(!showActiveKey)}
                className="font-mono text-[11px] text-[#5C3A47] dark:text-[#FCEBF2] break-all select-all cursor-pointer font-medium hover:text-[#C96990] transition-colors"
                title={showActiveKey ? 'Nhấn để ẩn bớt' : 'Nhấn để xem toàn bộ chuỗi key'}
              >
                {showActiveKey ? effectiveActiveKey : maskKey(effectiveActiveKey)}
              </span>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowActiveKey(!showActiveKey)}
                  className="p-1.5 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white cursor-pointer rounded-lg hover:bg-[#FFEAF3] dark:hover:bg-white/10 transition-colors"
                  title={showActiveKey ? 'Ẩn key' : 'Xem toàn bộ chuỗi key'}
                >
                  {showActiveKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopyActiveKey(effectiveActiveKey)}
                  className="p-1.5 text-[#A87289] hover:text-[#C96990] dark:hover:text-[#F2A7C6] cursor-pointer rounded-lg hover:bg-[#FFEAF3] dark:hover:bg-white/10 transition-colors"
                  title="Sao chép key này ra bộ nhớ tạm"
                >
                  {copiedActiveKey ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                {copiedActiveKey && (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold px-1 animate-pulse">
                    Đã copy!
                  </span>
                )}
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-[#A87289] dark:text-[#BFA1B0]">
              Chưa có API Key nào được chọn. Nhập key ở form bên dưới để kích hoạt.
            </p>
          )}

          {!isEffectiveKeyInPool && effectiveActiveKey && (
            <div className="flex items-center justify-between text-[11px] text-[#8C4362] dark:text-[#FFB5D5] bg-[#FFEAF3] dark:bg-[#4A2033] px-3 py-2 rounded-xl border border-[#F7C6DA] dark:border-[#5C2B42]">
              <span>Key cũ từ phiên trước chưa nằm trong danh sách xoay.</span>
              <button
                type="button"
                onClick={handleAddStandaloneKeyToPool}
                className="font-bold underline cursor-pointer hover:opacity-80 text-[#C96990] dark:text-[#F2A7C6]"
              >
                Lưu vào kho ngay
              </button>
            </div>
          )}
        </div>

        {/* Form thêm key đơn lẻ rộng rãi, không bị co chật */}
        <div className="space-y-2.5 p-3 rounded-2xl bg-[#FFF8FA] dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042]">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-[#6E4253] dark:text-[#F4C2D7]">
                Nhập API Key {currentProviderMeta.name}:
              </label>
              <button
                type="button"
                onClick={handlePasteFromClipboard}
                className="text-[10px] text-[#C96990] dark:text-[#F2A7C6] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                title="Dán nhanh chuỗi key từ bộ nhớ tạm"
              >
                <Clipboard className="w-3 h-3" />
                <span>Dán từ clipboard</span>
              </button>
            </div>

            <div className="relative">
              <input
                type={showKeyText ? 'text' : 'password'}
                placeholder={`Dán chuỗi API Key vào đây (VD: ${currentProvider === 'groq' ? 'gsk_...' : currentProvider === 'openrouter' ? 'sk-or-v1-...' : 'AIzaSy...'})`}
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                className="w-full pl-3 pr-10 py-2.5 rounded-xl bg-white dark:bg-[#1C1017] border border-[#F5C6DA] dark:border-[#523042] font-mono text-xs text-[#5C3A47] dark:text-white placeholder-[#A87289]/60 focus:outline-none focus:border-[#E58BB1] shadow-2xs"
              />
              <button
                type="button"
                onClick={() => setShowKeyText(!showKeyText)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white cursor-pointer p-1"
                title={showKeyText ? 'Ẩn key' : 'Hiện key'}
              >
                {showKeyText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Tên gợi nhớ (VD: Tài khoản 1, Key dự phòng)"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#1C1017] border border-[#F5C6DA] dark:border-[#523042] text-xs text-[#5C3A47] dark:text-white placeholder-[#A87289]/60"
            />

            <button
              type="button"
              onClick={handleAddKey}
              disabled={!newKey.trim()}
              className="px-4 py-2 rounded-xl bg-[#E58BB1] hover:bg-[#D977A0] disabled:opacity-40 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors shadow-2xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Thêm vào kho</span>
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#A87289] pt-1">
            <span>Hệ thống tự động xoay giữa các key khi gặp Rate Limit (429).</span>
            <button
              type="button"
              onClick={() => setIsBatchOpen(!isBatchOpen)}
              className="text-[#C96990] dark:text-[#F2A7C6] underline hover:opacity-80 cursor-pointer font-medium"
            >
              {isBatchOpen ? 'Đóng dán hàng loạt' : 'Dán nhiều key'}
            </button>
          </div>
        </div>

        {/* Form dán hàng loạt */}
        {isBatchOpen && (
          <div className="p-2.5 rounded-xl bg-[#FFF0F6] dark:bg-[#331B27] border border-[#FCD6E5] dark:border-[#593046] space-y-2">
            <span className="block font-medium text-[#7A4057] dark:text-[#F2A7C6]">
              Dán danh sách API Key (mỗi dòng 1 key):
            </span>
            <textarea
              rows={3}
              placeholder={`key_1_...\nkey_2_...\nkey_3_...`}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              className="w-full p-2 rounded-lg bg-white dark:bg-[#1E1219] border border-[#F5C6DA] dark:border-[#523042] font-mono text-[11px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsBatchOpen(false)}
                className="px-2.5 py-1 rounded-lg text-[#8C4362] hover:bg-[#FFE0ED] text-[11px]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleBatchImport}
                disabled={!batchText.trim()}
                className="px-3 py-1 rounded-lg bg-[#E58BB1] text-white font-medium text-[11px] disabled:opacity-40"
              >
                Nhập danh sách
              </button>
            </div>
          </div>
        )}

        {/* Danh sách các key đã lưu trong kho */}
        <div className="space-y-1.5 pt-1">
          {providerKeys.length === 0 ? (
            <div className="p-3 rounded-xl bg-[#FFF8FA] dark:bg-white/5 border border-dashed border-[#F5C6DA] text-center text-[#A87289] dark:text-[#C7A3B3]">
              Chưa có key nào trong kho cho {currentProviderMeta.name}. Nhập key ở trên để bắt đầu.
            </div>
          ) : (
            providerKeys.map((item, idx) => {
              const isPrimary = userProfile.aiConfig.apiKey === item.key;
              const isRotatable = item.isActive !== false;

              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between p-2 rounded-xl border transition-all ${
                    isPrimary
                      ? 'bg-[#FFF2F7] dark:bg-[#4A2337]/60 border-[#E58BB1]'
                      : 'bg-[#FFFDFE] dark:bg-white/5 border-[#F5C6DA]/70 dark:border-[#523042]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => handleSelectPrimary(item.key)}
                      className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                        isPrimary
                          ? 'border-[#E58BB1] bg-[#E58BB1] text-white'
                          : 'border-[#CCA0B3] bg-white dark:bg-[#20121A]'
                      }`}
                      title={isPrimary ? 'Key chính đang kích hoạt' : 'Bấm để chọn làm key chính'}
                    >
                      {isPrimary && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[#5C3A47] dark:text-[#F7CADF] truncate text-[11px]">
                          {item.label || `Key #${idx + 1}`}
                        </span>
                        {isPrimary && (
                          <span className="px-1.5 py-0.2 rounded-md bg-[#E58BB1] text-white text-[9px] font-semibold">
                            Chính
                          </span>
                        )}
                        {!isRotatable && (
                          <span className="px-1.5 py-0.2 rounded-md bg-gray-200 dark:bg-white/10 text-gray-600 dark:text-gray-300 text-[9px]">
                            Tắt xoay
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          onClick={() => handleToggleRevealKey(item.id)}
                          className="font-mono text-[10px] text-[#A87289] dark:text-[#BFA1B0] break-all select-all cursor-pointer hover:text-[#5C3A47] dark:hover:text-white transition-colors"
                          title={revealedKeyIds[item.id] ? 'Nhấn để ẩn bớt' : 'Nhấn để xem chuỗi key đầy đủ'}
                        >
                          {revealedKeyIds[item.id] ? item.key : maskKey(item.key)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleRevealKey(item.id)}
                          className="p-1 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-[#F7CADF] cursor-pointer rounded-md hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                          title={revealedKeyIds[item.id] ? 'Ẩn bớt key' : 'Xem toàn bộ chuỗi key'}
                        >
                          {revealedKeyIds[item.id] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyKey(item.id, item.key)}
                          className="p-1 text-[#A87289] hover:text-[#C96990] dark:hover:text-[#F2A7C6] cursor-pointer rounded-md hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                          title="Sao chép key ra clipboard"
                        >
                          {copiedKeyId === item.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        </button>
                        {copiedKeyId === item.id && (
                          <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold animate-pulse">
                            Đã copy!
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleKeyActive(item.id)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-medium transition-colors cursor-pointer ${
                        isRotatable
                          ? 'bg-[#FFEAF3] dark:bg-[#5C2E46] text-[#A84B73] dark:text-[#FFC2DD]'
                          : 'bg-gray-100 dark:bg-white/10 text-gray-400'
                      }`}
                      title={isRotatable ? 'Key đang tham gia xoay vòng' : 'Key này bị tạm dừng xoay'}
                    >
                      {isRotatable ? 'Xoay ON' : 'Xoay OFF'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemoveKey(item.id)}
                      className="p-1 rounded-lg text-[#C96990] hover:text-[#992E5B] hover:bg-[#FFEAF3] dark:hover:bg-white/10 transition-colors cursor-pointer"
                      title="Xóa key khỏi kho"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
