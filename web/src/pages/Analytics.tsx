import { Flex, Heading } from '@chakra-ui/react'
import { AnalyticsFilterRow, BasketCard } from '../components/analytics/BasketCard'
import { BridgeCard } from '../components/analytics/BridgeCard'
import { ForecastCard } from '../components/analytics/ForecastCard'
import { TransitionCard } from '../components/analytics/TransitionCard'
import { useT } from '../i18n'

export function Analytics() {
  const t = useT()
  return (
    <Flex direction="column" gap="5" minW="0">
      <Heading as="h1" fontSize="2xl" fontWeight="semibold" color="fg.default">{t('analytics.title')}</Heading>
      <AnalyticsFilterRow />
      {/* Kartu Keranjang di atas, tepat di bawah filter rentang yang hanya berlaku untuknya. */}
      <BasketCard />
      <ForecastCard />
      <BridgeCard />
      <TransitionCard />
    </Flex>
  )
}
