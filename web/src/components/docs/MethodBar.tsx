import { Box, Flex, Text } from '@chakra-ui/react'
import { CopyButton } from './CopyButton'

/** Baris "metode + nama" seperti bilah endpoint: lencana kecil, nama dalam mono, tombol salin. */
export function MethodBar({ method, value, tag }: { method: string; value: string; tag?: string }) {
  return (
    <Flex align="center" wrap="wrap" gap="2" columnGap="3" bg="code.bg" borderWidth="1px" borderColor="border.subtle" borderRadius="chip" pl="2" pr="1.5" py="1.5" minH="12">
      <Box as="span" px="2" h="7" display="inline-flex" alignItems="center" borderRadius="8px" bg="bg.panel" boxShadow="soft" fontFamily="mono" fontSize="13px" color="fg.default">{method}</Box>
      <Text fontFamily="mono" fontSize="14px" color="fg.default" flex="1 1 160px" minW="0" overflowWrap="break-word">{value}</Text>
      {tag && <Box as="span" px="2" h="6" display="inline-flex" alignItems="center" borderRadius="8px" bg="delta.up.bg" color="delta.up.fg" fontSize="12px" fontWeight="medium">{tag}</Box>}
      <CopyButton text={value} />
    </Flex>
  )
}
