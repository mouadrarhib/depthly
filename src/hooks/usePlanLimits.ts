import { useMyGroupLeaderboards } from '@/hooks/useGroupLeaderboards'
import { usePlan, FREE_LIMITS } from '@/hooks/usePlan'
import { useProjects } from '@/hooks/useProjects'


export function useProjectLimit() {
  const { plan, isPro }    = usePlan()
  const { data: projects } = useProjects()
  const count = projects?.length ?? 0
  const max   = FREE_LIMITS.maxProjects
  return {
    isAtLimit: plan !== undefined && !isPro && count >= max,
    count,
    max,
    isPro,
  }
}

export function useAnalyticsWindow() {
  const { isPro } = usePlan()
  return {
    windowDays: isPro ? 9999 : FREE_LIMITS.analyticsWindowDays,
    isPro,
  }
}

export function useCanExportCSV() {
  const { isPro } = usePlan()
  return { canExport: isPro, isPro }
}

export function useCanAppearOnLeaderboard() {
  const { isPro } = usePlan()
  return { canAppear: isPro, isPro }
}

export function useGroupLeaderboardCreationLimit() {
  const { groupLeaderboardLimits, isPro } = usePlan()
  const { data: groups, isLoading } = useMyGroupLeaderboards()
  const activeOwned = (groups ?? []).filter((group) => group.role === 'creator' && group.status === 'active').length
  return {
    count: activeOwned,
    max: groupLeaderboardLimits.maxActive,
    maxMembers: groupLeaderboardLimits.maxMembers,
    isAtLimit: activeOwned >= groupLeaderboardLimits.maxActive,
    isLoading,
    isPro,
  }
}
