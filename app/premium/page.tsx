'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  initializeStoreKit,
  isNativePlatform,
  isPremiumActive,
  purchasePremium,
  restorePurchases,
  getProductPrice,
  PRODUCT_IDS,
} from '@/app/lib/storekit'
import { FREE_CHECKS_PER_WEEK } from '@/app/lib/free-checks'

const CHECK = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="20 6 9 17 4 12" />
  </svg>
)

export default function PremiumPage() {
  const router = useRouter()
  const [native, setNative] = useState(false)
  const [price, setPrice] = useState('$4.99')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    setNative(isNativePlatform())
    const init = async () => {
      await initializeStoreKit()
      if (await isPremiumActive()) {
        router.replace('/')
        return
      }
      setPrice(await getProductPrice(PRODUCT_IDS.PREMIUM_MONTHLY, '$4.99'))
    }
    init()
  }, [router])

  const handleSubscribe = async () => {
    setBusy(true)
    setMessage(null)
    const result = await purchasePremium()
    setBusy(false)
    if (result.success) {
      router.replace('/')
    } else if (result.error && result.error !== 'User cancelled') {
      setMessage(result.error)
    }
  }

  const handleRestore = async () => {
    setBusy(true)
    setMessage(null)
    const result = await restorePurchases()
    setBusy(false)
    if (result.success && (await isPremiumActive())) {
      router.replace('/')
    } else if (result.success) {
      setMessage('No active Premium subscription was found for this Apple ID.')
    } else {
      setMessage(result.error || 'Restore failed. Please try again.')
    }
  }

  return (
    <main className="container">
      <div className="header">
        <h1>KidneyCare+ Premium</h1>
        <p>Everything you need after your transplant, in one plan.</p>
      </div>

      <div className="card">
        <ul className="feature-list">
          <li>{CHECK}<span>Unlimited AI food and label checks</span></li>
          <li>{CHECK}<span>Transplant friendly meal recommendations</span></li>
          <li>{CHECK}<span>Health Vitals: blood pressure and glucose tracking</span></li>
          <li>{CHECK}<span>Medication reminders (always free)</span></li>
        </ul>

        {native ? (
          <>
            {message && <p className="store-status-message">{message}</p>}
            <button className="purchase-btn" onClick={handleSubscribe} disabled={busy}>
              {busy ? 'Processing...' : 'Try Premium free for 7 days'}
            </button>
            <p className="purchase-note">
              7 days free, then {price} per month. Cancel anytime in Settings at least 24 hours before the trial ends. Payment is charged to your Apple ID and renews automatically unless cancelled.
            </p>
            <button className="restore-btn" onClick={handleRestore} disabled={busy}>
              Restore Purchases
            </button>
            <p className="paywall-legal">
              By subscribing, you agree to our{' '}
              <Link href="/disclaimer">Terms of Use (EULA)</Link> and{' '}
              <Link href="/privacy">Privacy Policy</Link>.
            </p>
          </>
        ) : (
          <p className="purchase-note">Premium is available in the KidneyCare+ app on iPhone and iPad.</p>
        )}

        <button className="restore-btn" onClick={() => router.replace('/')} disabled={busy}>
          Not now
        </button>
        <p className="purchase-note">Free plan: {FREE_CHECKS_PER_WEEK} AI checks every week.</p>
      </div>
    </main>
  )
}
