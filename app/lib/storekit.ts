import { Capacitor } from '@capacitor/core'
import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases'

// Product IDs - create these in App Store Connect
export const PRODUCT_IDS = {
  HEALTH_VITALS: 'health_vitals_499',
  MEAL_RECOMMENDATIONS: 'meal_recommendations_499',
  // Auto-renewing subscription: unlimited AI checks + meals + vitals
  PREMIUM_MONTHLY: 'kidneycare_premium_monthly',
}

// Storage keys for tracking purchases
const STORAGE_KEYS = {
  HEALTH_VITALS: 'entitlement_health_vitals',
  MEAL_RECOMMENDATIONS: 'entitlement_meal_recommendations',
  PREMIUM_EXPIRES: 'entitlement_premium_expires',
}

let isInitialized = false
let initializationPromise: Promise<boolean> | null = null
let lastInitError: string | null = null

/**
 * Initialize StoreKit - call once on app startup
 * Returns true if initialization was successful
 */
export async function initializeStoreKit(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return false
  }

  if (isInitialized) {
    return true
  }

  // If already initializing, wait for that to complete
  if (initializationPromise) {
    return initializationPromise
  }

  initializationPromise = doInitializeStoreKit()
  const result = await initializationPromise

  // Reset promise if failed so we can retry later
  if (!result) {
    initializationPromise = null
  }

  return result
}

async function doInitializeStoreKit(): Promise<boolean> {
  try {
    const { isBillingSupported } = await NativePurchases.isBillingSupported()

    if (!isBillingSupported) {
      lastInitError = 'In-app purchases are not supported on this device.'
      return false
    }

    isInitialized = true
    lastInitError = null
    // Sync entitlements with the App Store (renewals, expirations, refunds)
    refreshPurchases().catch(() => {})
    return true
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    lastInitError = `Store initialization failed: ${errorMessage}`
    return false
  }
}

/**
 * Force retry initialization (useful after network recovery)
 */
export async function retryInitializeStoreKit(): Promise<boolean> {
  if (isInitialized) {
    return true
  }

  initializationPromise = null
  lastInitError = null
  return initializeStoreKit()
}

/**
 * Get the last initialization error message
 */
export function getLastInitError(): string | null {
  return lastInitError
}

/**
 * Check if running on native platform (iOS/Android)
 */
export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform()
}

/**
 * Check if user has an active entitlement
 * Only trusts localStorage on native platform (set after real StoreKit purchase)
 */
export async function checkEntitlement(productId: string): Promise<boolean> {
  // On web, never grant access from localStorage — it can be tampered with
  if (!Capacitor.isNativePlatform()) {
    return false
  }

  const storageKey = productId === PRODUCT_IDS.HEALTH_VITALS
    ? STORAGE_KEYS.HEALTH_VITALS
    : STORAGE_KEYS.MEAL_RECOMMENDATIONS

  if (isPremiumActiveSync()) {
    return true
  }

  if (typeof window !== 'undefined') {
    const stored = localStorage.getItem(storageKey)
    if (stored === 'true') {
      return true
    }
  }

  return false
}

/**
 * Premium subscription status from the cached expiry (native only)
 */
function isPremiumActiveSync(): boolean {
  if (!Capacitor.isNativePlatform() || typeof window === 'undefined') return false
  const expires = localStorage.getItem(STORAGE_KEYS.PREMIUM_EXPIRES)
  if (!expires) return false
  return new Date(expires).getTime() > Date.now()
}

/**
 * Check if the Premium subscription is active
 */
export async function isPremiumActive(): Promise<boolean> {
  return isPremiumActiveSync()
}

/**
 * Read the user's real purchases from the App Store and update local entitlements.
 * Only products the user actually owns are unlocked.
 */
export async function refreshPurchases(): Promise<{
  hasPremium: boolean
  hasHealthVitals: boolean
  hasMealRecommendations: boolean
}> {
  const { purchases } = await NativePurchases.getPurchases()
  const owns = (id: string) => purchases.some(p => p.productIdentifier === id)

  const hasHealthVitals = owns(PRODUCT_IDS.HEALTH_VITALS)
  const hasMealRecommendations = owns(PRODUCT_IDS.MEAL_RECOMMENDATIONS)
  if (hasHealthVitals) localStorage.setItem(STORAGE_KEYS.HEALTH_VITALS, 'true')
  if (hasMealRecommendations) localStorage.setItem(STORAGE_KEYS.MEAL_RECOMMENDATIONS, 'true')

  const now = Date.now()
  const sub = purchases.find(p =>
    p.productIdentifier === PRODUCT_IDS.PREMIUM_MONTHLY &&
    (p.isActive === true || (p.expirationDate ? new Date(p.expirationDate).getTime() > now : false))
  )
  if (sub) {
    const expires = sub.expirationDate || new Date(now + 24 * 60 * 60 * 1000).toISOString()
    localStorage.setItem(STORAGE_KEYS.PREMIUM_EXPIRES, expires)
  } else {
    localStorage.removeItem(STORAGE_KEYS.PREMIUM_EXPIRES)
  }

  return { hasPremium: !!sub, hasHealthVitals, hasMealRecommendations }
}

/**
 * Check if the device can make purchases
 */
export function canMakePurchases(): boolean {
  if (!Capacitor.isNativePlatform()) {
    return false // Web cannot make purchases — must use native app
  }
  return isInitialized
}

/**
 * Get store availability status for UI display
 */
export function getStoreStatus(): { available: boolean; message: string } {
  if (!Capacitor.isNativePlatform()) {
    return { available: false, message: 'Purchases are only available in the iOS app' }
  }

  if (isInitialized) {
    return { available: true, message: 'Store ready' }
  }

  if (lastInitError) {
    return { available: false, message: lastInitError }
  }

  return { available: false, message: 'Store not initialized yet' }
}

/**
 * Purchase a specific product by ID
 */
async function purchaseProduct(productId: string): Promise<{
  success: boolean
  error?: string
}> {
  const isSubscription = productId === PRODUCT_IDS.PREMIUM_MONTHLY
  const storageKey = productId === PRODUCT_IDS.HEALTH_VITALS
    ? STORAGE_KEYS.HEALTH_VITALS
    : STORAGE_KEYS.MEAL_RECOMMENDATIONS

  if (!Capacitor.isNativePlatform()) {
    return { success: false, error: 'Purchases are only available in the iOS app. Download KidneyCare+ from the App Store.' }
  }

  // Ensure store is initialized before attempting purchase
  if (!isInitialized) {
    const initialized = await initializeStoreKit()
    if (!initialized) {
      const errorMsg = lastInitError || 'Store not available. Please try again.'
      return { success: false, error: errorMsg }
    }
  }

  try {
    const transaction = await NativePurchases.purchaseProduct({
      productIdentifier: productId,
      productType: isSubscription ? PURCHASE_TYPE.SUBS : PURCHASE_TYPE.INAPP,
      quantity: 1,
    })

    // Purchase succeeded — record entitlement
    if (isSubscription) {
      const expires = transaction?.expirationDate || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      localStorage.setItem(STORAGE_KEYS.PREMIUM_EXPIRES, expires)
    } else {
      localStorage.setItem(storageKey, 'true')
    }
    return { success: true }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Purchase failed'

    // Handle user cancellation
    if (errorMessage.includes('cancel') || errorMessage.includes('Cancel')) {
      return { success: false, error: 'User cancelled' }
    }

    // Handle payment restrictions
    if (errorMessage.includes('payment') || errorMessage.includes('Payment')) {
      return { success: false, error: 'Purchases are not allowed on this device. Please check your device settings.' }
    }

    // Handle network errors
    if (errorMessage.includes('network') || errorMessage.includes('connection')) {
      return { success: false, error: 'Network error. Please check your internet connection and try again.' }
    }

    // Handle product not found
    if (errorMessage.includes('not found') || errorMessage.includes('Cannot find') || errorMessage.includes('invalid')) {
      return { success: false, error: 'This product is temporarily unavailable. Please try again in a few moments.' }
    }

    return { success: false, error: errorMessage }
  }
}

/**
 * Purchase Health Vitals feature
 */
export async function purchaseHealthVitals(): Promise<{ success: boolean; error?: string }> {
  return purchaseProduct(PRODUCT_IDS.HEALTH_VITALS)
}

/**
 * Purchase the Premium monthly subscription
 */
export async function purchasePremium(): Promise<{ success: boolean; error?: string }> {
  return purchaseProduct(PRODUCT_IDS.PREMIUM_MONTHLY)
}

/**
 * Purchase Meal Recommendations feature
 */
export async function purchaseMealRecommendations(): Promise<{ success: boolean; error?: string }> {
  return purchaseProduct(PRODUCT_IDS.MEAL_RECOMMENDATIONS)
}

/**
 * Restore previous purchases
 */
export async function restorePurchases(): Promise<{
  success: boolean
  hasHealthVitals: boolean
  hasMealRecommendations: boolean
  error?: string
}> {
  // On web, restore is not available
  if (!Capacitor.isNativePlatform()) {
    return { success: false, hasHealthVitals: false, hasMealRecommendations: false, error: 'Restore is only available in the iOS app' }
  }

  // Ensure store is initialized
  if (!isInitialized) {
    await initializeStoreKit()
  }

  try {
    await NativePurchases.restorePurchases()

    // Check what the user actually owns (getProduct only returns store
    // listings, so it must not be used to decide ownership)
    const { hasPremium, hasHealthVitals: ownsVitals, hasMealRecommendations: ownsMeals } = await refreshPurchases()
    const hasHealthVitals = ownsVitals || hasPremium
    const hasMealRecommendations = ownsMeals || hasPremium

    return { success: true, hasHealthVitals, hasMealRecommendations }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Restore failed'
    return { success: false, hasHealthVitals: false, hasMealRecommendations: false, error: errorMessage }
  }
}

/**
 * Check if Health Vitals is unlocked
 */
export async function isHealthVitalsUnlocked(): Promise<boolean> {
  return checkEntitlement(PRODUCT_IDS.HEALTH_VITALS)
}

/**
 * Check if Meal Recommendations is unlocked
 */
export async function isMealRecommendationsUnlocked(): Promise<boolean> {
  return checkEntitlement(PRODUCT_IDS.MEAL_RECOMMENDATIONS)
}

/**
 * Get the localized price string for a product from StoreKit.
 * Returns the store price (e.g. "$4.99", "€4,99") or a fallback.
 */
export async function getProductPrice(productId: string, fallback: string = ''): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    return fallback
  }

  if (!isInitialized) {
    await initializeStoreKit()
  }

  try {
    const { product } = await NativePurchases.getProduct({
      productIdentifier: productId,
      productType: productId === PRODUCT_IDS.PREMIUM_MONTHLY ? PURCHASE_TYPE.SUBS : PURCHASE_TYPE.INAPP,
    })

    if (product?.priceString) {
      return product.priceString
    }
    return fallback
  } catch {
    return fallback
  }
}

let premiumOfferedCache: boolean | null = null

/**
 * True when the Premium subscription can be bought on this device.
 * Until Apple approves the subscription, the App Store doesn't return it,
 * so the app keeps working as before (no weekly limit).
 */
export async function isPremiumOffered(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  if (premiumOfferedCache !== null) return premiumOfferedCache
  try {
    await initializeStoreKit()
    const { product } = await NativePurchases.getProduct({
      productIdentifier: PRODUCT_IDS.PREMIUM_MONTHLY,
      productType: PURCHASE_TYPE.SUBS,
    })
    premiumOfferedCache = !!product?.identifier
  } catch {
    premiumOfferedCache = false
  }
  return premiumOfferedCache
}
