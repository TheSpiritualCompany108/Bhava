import React from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { inr } from "../shop/shopUtils";
import styles from "./CheckoutPage.module.css";

/** Shown after an online payment or Magic Checkout. Guests have no My Orders page, so this carries everything they need. */
export default function OrderPlacedPage() {
  const navigate = useNavigate();
  const order = useLocation().state?.order;
  if (!order?.orderId) return <Navigate to="/" replace />;

  const signedIn = !!localStorage.getItem("bhava_token");
  const cod = order.paymentMethod === "cod";
  const place = [order.city, order.state].filter(Boolean).join(", ");
  return (
    <div className={styles.successPage}>
      <div className={styles.successWrap}>
        <div className={styles.success} role="status">
          <div className={styles.successHero}>
            <p className={styles.successKicker}>{order.pending ? "Confirming your order" : "Order confirmed"}</p>
            <h1 className={styles.successTitle}>{order.pending ? "We are confirming your payment" : "Thank you — your order is placed"}</h1>
            <p className={styles.successText}>
              {order.pending
                ? "This can take a few minutes. Please do not pay again. Keep the order ID below in case you need to contact us."
                : <>Your sacred offerings are being prepared with care.{order.phone && <> We&apos;ll contact you on <strong>{order.phone}</strong> about delivery.</>}</>}
            </p>
          </div>
          <div className={styles.successCard}>
            <div className={styles.successRow}><span>Order ID</span><strong>#{String(order.orderId).slice(-8).toUpperCase()}</strong></div>
            {!order.pending && (
              <>
                <div className={styles.successRow}><span>{cod ? "Amount to pay" : "Amount paid"}</span><strong className={styles.payAmount}>{inr(order.total)}</strong></div>
                <div className={styles.successRow}><span>Payment</span><strong>{cod ? "Cash on Delivery" : "Paid online"}</strong></div>
                {place && <div className={styles.successRow}><span>Delivering to</span><strong>{place} – {order.pincode}</strong></div>}
              </>
            )}
          </div>
          <div className={styles.successActions}>
            {signedIn && <button type="button" className={styles.primaryBtn} onClick={() => navigate("/account/orders")}>View My Orders</button>}
            <button type="button" className={signedIn ? styles.ghostBtn : styles.primaryBtn} onClick={() => navigate("/products")}>Continue Shopping</button>
          </div>
        </div>
      </div>
    </div>
  );
}
