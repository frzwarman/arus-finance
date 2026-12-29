/**
 * "Look around a sample household": the whole app against an in-memory
 * backend, in this tab only. The address decides, once, before the Supabase
 * client exists: everything under /demo is the sample, and nothing else is.
 * So Back leads out of it, a reload stays in it, and nothing has to be stored.
 */
export const isDemo = /^\/demo(\/|$)/i.test(location.pathname)
if (isDemo) document.documentElement.dataset.sample = ''

/** The household's own workspace. Here, not in src/demo: a normal visit loads nothing from there. */
export const HOME = 'aaaaaaaa-0000-4000-8000-000000000002'

/**
 * The twelve months of 2026 in the sample household, in rupiah: income, then
 * bills, transport, groceries, education and everything else. Written down
 * here, because the first page does not load the household itself;
 * tests/unit/demo.test.tsx holds these figures to it.
 */
export const SAMPLE_YEAR = [
  [23_500_000, 6_131_500, 4_250_500, 2_899_500, 1_495_500, 5_723_000],
  [26_250_000, 6_139_000, 3_814_000, 2_661_000, 1_391_500, 4_665_500],
  [47_000_000, 6_137_000, 6_353_500, 2_430_500, 1_457_000, 8_389_500],
  [25_400_000, 6_135_500, 3_947_000, 2_498_000, 1_460_500, 4_852_000],
  [26_900_000, 6_125_000, 3_958_000, 2_925_500, 1_396_000, 4_573_500],
  [23_500_000, 6_137_000, 3_990_000, 2_494_000, 1_472_500, 8_525_500],
  [23_500_000, 6_143_500, 4_292_500, 2_617_000, 4_229_000, 4_774_500],
  [23_500_000, 6_128_500, 4_043_500, 2_784_500, 1_396_000, 5_488_000],
  [25_750_000, 6_139_000, 3_983_500, 2_372_500, 1_453_000, 4_614_000],
  [23_500_000, 6_137_500, 4_037_000, 2_881_500, 1_414_500, 5_294_500],
  [23_500_000, 6_123_500, 3_999_000, 2_552_000, 1_484_500, 5_904_000],
  [26_600_000, 6_132_000, 5_017_000, 1_932_500, 1_388_000, 4_801_500],
] as const

/** Full page loads both ways: nothing of one world stays in memory in the other. */
export const enterDemo = () => location.assign('/demo')
export const leaveDemo = () => location.assign('/')

const backend = () => import('@/demo/backend')
const kept = new Map<string, string>()
/** Supabase names its channel between tabs after this, and two samples must not swap people. */
const KEY = `arus.demo.auth.${Math.random()}`

/** What createClient gets instead of a server: loaded only when someone looks around. */
export const sampleClient = {
  global: {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => (await backend()).answer(input, init),
  },
  auth: {
    storageKey: KEY,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storage: {
      getItem: async (key: string) => kept.get(key) ?? (key === KEY ? JSON.stringify((await backend()).session()) : null),
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  },
}
