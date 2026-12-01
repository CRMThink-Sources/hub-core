'use client'

import { BillingView } from '@/components/layouts/shared/billing/billing-view'
import { FreeUsageMeter } from '../_components/pagamentos/free-usage-meter'

export default function ClicksignPagamentosPage() {
  return <BillingView app="clicksign" freePlanExtra={<FreeUsageMeter />} />
}
