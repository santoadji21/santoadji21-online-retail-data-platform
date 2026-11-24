import { Flex, Heading } from '@chakra-ui/react'
import { BridgeCard } from '../components/insight/BridgeCard'
import { ForecastCard } from '../components/insight/ForecastCard'
import { TransitionCard } from '../components/insight/TransitionCard'
import { useT } from '../i18n'

export function Insight() {
  const t = useT()
  return (
    <Flex direction="column" gap="5" minW="0">
      <Heading as="h1" fontSize="2xl" fontWeight="semibold" color="fg.default">{t('insight.title')}</Heading>
      <ForecastCard />
      <BridgeCard />
      <TransitionCard />
    </Flex>
  )
}
