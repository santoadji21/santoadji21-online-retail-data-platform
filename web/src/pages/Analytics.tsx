import { chakra, Flex, Heading, Text } from '@chakra-ui/react'
import { AnalyticsFilterRow, BasketCard } from '../components/analytics/BasketCard'
import { BridgeCard } from '../components/analytics/BridgeCard'
import { ForecastCard } from '../components/analytics/ForecastCard'
import { TransitionCard } from '../components/analytics/TransitionCard'
import { StickyBar } from '../app/StickyBar'
import { useT } from '../i18n'

const JUMPS = [
  { id: 'analytics-basket', key: 'analytics.bk.title' },
  { id: 'analytics-forecast', key: 'analytics.fc.title' },
  { id: 'analytics-bridge', key: 'analytics.br.title' },
  { id: 'analytics-transitions', key: 'analytics.mx.title' },
] as const

const reduce = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function Analytics() {
  const t = useT()
  return (
    <Flex direction="column" gap="5" minW="0">
      <Flex direction="column" gap="3">
        <div>
          <Heading as="h1" fontSize="3xl" fontWeight="semibold" letterSpacing="-0.02em" color="fg.default">{t('analytics.title')}</Heading>
          <Text color="fg.muted" mt="1">{t('analytics.subtitle')}</Text>
        </div>
      </Flex>
      <StickyBar testId="analytics-sticky">
        <Flex direction="column" gap="2">
          <Flex as="nav" aria-label={t('analytics.jump')} gap="2" wrap="wrap">
            {JUMPS.map((j) => (
              <chakra.button
                key={j.id}
                type="button"
                onClick={() => document.getElementById(j.id)?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' })}
                h="8"
                px="3.5"
                borderRadius="pill"
                borderWidth="1px"
                borderColor="grid.line"
                bg="bg.panel"
                color="fg.default"
                fontSize="13px"
                cursor="pointer"
                transitionProperty="background-color, border-color"
                transitionDuration="faster"
                _hover={{ bg: 'accent.subtle', borderColor: 'accent.solid' }}
                _focusVisible={{ outline: '2px solid', outlineColor: 'accent.solid', outlineOffset: '2px' }}
                _motionReduce={{ transition: 'none' }}
              >
                {t(j.key)}
              </chakra.button>
            ))}
          </Flex>
          <AnalyticsFilterRow />
        </Flex>
      </StickyBar>
      {/* Kartu Keranjang di atas, tepat di bawah filter rentang yang hanya berlaku untuknya. */}
      <BasketCard />
      <ForecastCard />
      <BridgeCard />
      <TransitionCard />
    </Flex>
  )
}
