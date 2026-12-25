import { Navigate, useParams, useSearchParams } from 'react-router'
import { buildTradePath, ROUTES } from './paths'

/** Old Markets URLs now open the Trade terminal with the same venue and pair. */
export function MarketsRedirect() {
  const { exchange, symbol } = useParams()
  const [searchParams] = useSearchParams()
  const venue =
    exchange ||
    searchParams.get('exchange') ||
    searchParams.get('venue') ||
    undefined
  const pair = symbol || searchParams.get('symbol') || undefined
  if (!venue && !pair) {
    return <Navigate to={ROUTES.planning} replace />
  }
  return (
    <Navigate
      to={buildTradePath({ venue, symbol: pair })}
      replace
    />
  )
}
