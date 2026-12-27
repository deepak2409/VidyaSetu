import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Home, Plus, School, ShoppingBag, ShoppingCart } from 'lucide-react-native';
import { apiFetch, formatInr } from '../services/apiClient';
import { MarketplaceProductItem, SiblingChild } from '../types/models';

interface Props {
  primaryColor: string;
  child: SiblingChild;
}

export function StoreScreen({ primaryColor, child }: Props) {
  const [products, setProducts] = useState<MarketplaceProductItem[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [fulfillmentMode, setFulfillmentMode] = useState<
    'SCHOOL_PICKUP' | 'HOME_DELIVERY'
  >('SCHOOL_PICKUP');
  const [checkingOut, setCheckingOut] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    try {
      const res = await apiFetch<{ products: MarketplaceProductItem[] }>(
        '/marketplace/products'
      );
      setProducts(res.products);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load store items');
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  // Extract child grade (e.g. "Class 5-A" -> "5") and gender ("M" -> "BOYS", "F" -> "GIRLS")
  const childGrade = (child.class_name || '').match(/\d+/)?.[0] || '';
  const childGender =
    child.gender === 'M' ? 'BOYS' : child.gender === 'F' ? 'GIRLS' : 'ALL';

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const metaGrade = p.metadata?.classGrade;
      const metaGender = p.metadata?.gender;
      const gradeMatch =
        !metaGrade ||
        metaGrade === 'ALL' ||
        metaGrade === childGrade ||
        (childGrade && p.title.includes(`Class ${childGrade}`));
      const genderMatch =
        !metaGender || metaGender === 'ALL' || metaGender === childGender;
      return gradeMatch && genderMatch;
    });
  }, [products, childGrade, childGender]);

  const cartItems = Object.entries(cart)
    .filter(([, qty]) => qty > 0)
    .map(([productId, quantity]) => ({
      productId,
      quantity,
      product: products.find((p) => p.id === productId),
    }))
    .filter((i) => Boolean(i.product));

  const cartTotalPaise = cartItems.reduce(
    (sum, item) => sum + (item.product?.price_paise || 0) * item.quantity,
    0
  );

  async function handleCheckout() {
    if (cartItems.length === 0) return;
    setCheckingOut(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        checkoutNo: string;
        razorpayOrderId: string;
        totalPaise: number;
      }>('/marketplace/checkout', {
        method: 'POST',
        body: JSON.stringify({
          studentId: child.id,
          deliveryAddress:
            fulfillmentMode === 'SCHOOL_PICKUP'
              ? `SCHOOL_PICKUP: ${child.class_name} (Roll #${child.roll_no || 'N/A'})`
              : 'Home Delivery (Registered Parent Address)',
          items: cartItems.map((c) => ({
            productId: c.productId,
            quantity: c.quantity,
          })),
        }),
      });
      setStatusMsg(
        `Order ${res.checkoutNo} placed (${formatInr(
          res.totalPaise
        )}). Razorpay split order: ${res.razorpayOrderId}`
      );
      setCart({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setCheckingOut(false);
    }
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.filterHeader}>
        <ShoppingBag size={18} color={primaryColor} />
        <Text style={styles.heading}>
          School Store &bull; Auto-filtered for {child.full_name} ({child.class_name})
        </Text>
      </View>

      {/* School Pickup vs Home Delivery Toggle */}
      <View style={styles.deliveryRow}>
        <TouchableOpacity
          onPress={() => setFulfillmentMode('SCHOOL_PICKUP')}
          style={[
            styles.deliveryOption,
            fulfillmentMode === 'SCHOOL_PICKUP' && {
              borderColor: primaryColor,
              backgroundColor: '#EFF6FF',
            },
          ]}
        >
          <School
            size={16}
            color={fulfillmentMode === 'SCHOOL_PICKUP' ? primaryColor : '#64748B'}
          />
          <Text style={styles.deliveryTitle}>School Pickup</Text>
          <Text style={styles.deliverySub}>Classroom roll-no bag</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setFulfillmentMode('HOME_DELIVERY')}
          style={[
            styles.deliveryOption,
            fulfillmentMode === 'HOME_DELIVERY' && {
              borderColor: primaryColor,
              backgroundColor: '#EFF6FF',
            },
          ]}
        >
          <Home
            size={16}
            color={fulfillmentMode === 'HOME_DELIVERY' ? primaryColor : '#64748B'}
          />
          <Text style={styles.deliveryTitle}>Home Delivery</Text>
          <Text style={styles.deliverySub}>Direct to home</Text>
        </TouchableOpacity>
      </View>

      {statusMsg && <Text style={styles.statusBanner}>{statusMsg}</Text>}
      {errorMsg && <Text style={styles.errorBanner}>{errorMsg}</Text>}

      {filteredProducts.map((prod) => {
        const qty = cart[prod.id] || 0;
        return (
          <View key={prod.id} style={styles.productCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.vendorText}>{prod.vendor_name}</Text>
              <Text style={styles.catBadge}>{prod.category}</Text>
            </View>
            <Text style={styles.prodTitle}>{prod.title}</Text>
            {prod.description && (
              <Text style={styles.prodDesc}>{prod.description}</Text>
            )}
            <View style={[styles.rowBetween, styles.prodFooter]}>
              <Text style={styles.price}>{formatInr(prod.price_paise)}</Text>
              <TouchableOpacity
                onPress={() =>
                  setCart((prev) => ({ ...prev, [prod.id]: (prev[prod.id] || 0) + 1 }))
                }
                style={[styles.addBtn, { backgroundColor: primaryColor }]}
              >
                <Plus size={14} color="#FFFFFF" />
                <Text style={styles.addBtnText}>
                  {qty > 0 ? `In Cart (${qty})` : 'Add to Bag'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}

      {cartItems.length > 0 && (
        <View style={styles.checkoutBar}>
          <View>
            <Text style={styles.checkoutCount}>
              {cartItems.reduce((s, c) => s + c.quantity, 0)} items &bull;{' '}
              {fulfillmentMode === 'SCHOOL_PICKUP' ? 'School Pickup' : 'Home Delivery'}
            </Text>
            <Text style={styles.checkoutTotal}>{formatInr(cartTotalPaise)}</Text>
          </View>
          <TouchableOpacity
            disabled={checkingOut}
            onPress={() => void handleCheckout()}
            style={[styles.checkoutBtn, { backgroundColor: primaryColor }]}
          >
            <ShoppingCart size={15} color="#FFFFFF" />
            <Text style={styles.checkoutBtnText}>
              {checkingOut ? 'Processing...' : 'Checkout'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, gap: 12 },
  filterHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heading: { fontSize: 14, fontWeight: '700', color: '#0F172A', flex: 1 },
  deliveryRow: { flexDirection: 'row', gap: 10 },
  deliveryOption: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  deliveryTitle: { fontSize: 13, fontWeight: '700', color: '#0F172A', marginTop: 2 },
  deliverySub: { fontSize: 11, color: '#64748B' },
  statusBanner: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    color: '#065F46',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 12,
    color: '#991B1B',
  },
  productCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  vendorText: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  catBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  prodTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  prodDesc: { fontSize: 12, color: '#475569' },
  prodFooter: { marginTop: 6 },
  price: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  checkoutBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  checkoutCount: { fontSize: 11, color: '#64748B' },
  checkoutTotal: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  checkoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  checkoutBtnText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
});
