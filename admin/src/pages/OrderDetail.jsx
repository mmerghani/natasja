import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Title } from 'react-admin';
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import { ConfirmDialog, ErrorBlock, FulfillmentChip, LoadingBlock, MetricRow, PageHeader, Panel, PaymentChip, Pill, Toast, AttentionPill } from '../components/ui.jsx';
import { orderAction, request } from '../api.js';
import { useAdminMe } from '../me.jsx';
import { colors } from '../theme.js';
import { formatDate, formatMoney, fullAddress, orderRef, titleCase } from '../format.js';

const ACTION_META = {
  cancel_hold: {
    title: 'Cancel this hold?',
    message: 'The reserved stock goes back to the shop. The order is marked failed, and the customer can start a new checkout.',
    confirmLabel: 'Cancel hold',
    confirmColor: 'error',
    success: 'Hold cancelled. The stock is back in the shop.',
  },
  mark_shipped: {
    title: 'Mark this order as shipped?',
    message: 'This records that the order left your hands. It does not buy a shipping label or send tracking to the customer.',
    confirmLabel: 'Mark shipped',
    confirmColor: 'primary',
    success: 'Order marked as shipped.',
  },
  restock: {
    title: 'Return items to stock?',
    message: 'Each item quantity is added back to its size or product once. Use this after a full refund when the parcel is back or was never sent.',
    confirmLabel: 'Return to stock',
    confirmColor: 'primary',
    success: 'Items returned to stock.',
  },
};

const EVENT_TONES = {
  created: '#b9ad97',
  held: '#f2b33d',
  paid: '#69d99a',
  expired: '#8d8270',
  released: '#f2b33d',
  shipped: '#9db9ff',
  refunded: '#d4b5ff',
  restocked: '#69d99a',
  alert_failed: '#ff8b80',
  late_payment_stock_conflict: '#ff8b80',
};

function eventColor(type) {
  return EVENT_TONES[type] || '#b9ad97';
}

function InfoLine({ label, children }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 2, py: 0.65 }}>
      <Typography component="span" sx={{ color: colors.muted, fontSize: '0.82rem' }}>
        {label}
      </Typography>
      <Box component="span" sx={{ textAlign: 'right', fontSize: '0.84rem', color: colors.cream, minWidth: 0 }}>
        {children}
      </Box>
    </Box>
  );
}

function StripeLinkRow({ label, value, url, onCopy }) {
  if (!value) {
    return (
      <InfoLine label={label}>
        <Typography component="span" sx={{ color: colors.faint, fontSize: '0.82rem' }}>
          Not available yet
        </Typography>
      </InfoLine>
    );
  }
  return (
    <Box sx={{ py: 0.8, borderBottom: `1px solid ${colors.line}` }}>
      <Typography sx={{ color: colors.muted, fontSize: '0.8rem', mb: 0.4 }}>{label}</Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Box
          component="code"
          sx={{
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: '0.78rem',
            color: colors.cream,
            backgroundColor: 'rgba(11,11,11,0.5)',
            border: `1px solid ${colors.line}`,
            borderRadius: '6px',
            px: 1,
            py: 0.6,
          }}
        >
          {value}
        </Box>
        <Tooltip title={`Copy ${label}`}>
          <IconButton size="small" onClick={() => onCopy(value, label)} aria-label={`Copy ${label}`} sx={{ color: colors.muted, '&:hover': { color: colors.gold } }}>
            <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
        {url ? (
          <Tooltip title="Open in Stripe Dashboard">
            <IconButton
              size="small"
              component="a"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${label} in Stripe`}
              sx={{ color: colors.muted, '&:hover': { color: colors.gold } }}
            >
              <OpenInNewRoundedIcon sx={{ fontSize: 17 }} />
            </IconButton>
          </Tooltip>
        ) : null}
      </Box>
    </Box>
  );
}

export default function OrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me } = useAdminMe();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [note, setNote] = useState('');
  const [noteDirty, setNoteDirty] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [actionBusy, setActionBusy] = useState(null);
  const [toast, setToast] = useState(null);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    request(`/api/admin/orders/${id}`)
      .then((data) => {
        if (!alive) return;
        setOrder(data);
        setNote(data.note || '');
        setNoteDirty(false);
      })
      .catch((e) => {
        if (alive) setError(e.message || 'Could not load this order.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id, tick]);

  async function copyValue(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      setToast({ severity: 'success', message: `${label} copied.` });
    } catch {
      setToast({ severity: 'error', message: 'Could not copy. Select the text and copy it manually.' });
    }
  }

  async function runAction(action) {
    if (!order || actionBusy) return;
    setActionBusy(action);
    try {
      const next = await orderAction(order.id, action);
      setOrder(next);
      if (!noteDirty) setNote(next.note || '');
      setToast({ severity: 'success', message: ACTION_META[action]?.success || 'Order updated.' });
    } catch (e) {
      setToast({ severity: 'error', message: e.message || 'Could not update the order.' });
    } finally {
      setActionBusy(null);
      setConfirmAction(null);
    }
  }

  async function saveNote() {
    if (!order || savingNote || !noteDirty) return;
    setSavingNote(true);
    try {
      const next = await request(`/api/admin/orders/${order.id}`, { method: 'PUT', body: { note } });
      setOrder(next);
      setNote(next.note || '');
      setNoteDirty(false);
      setToast({ severity: 'success', message: 'Note saved.' });
    } catch (e) {
      setToast({ severity: 'error', message: e.message || 'Could not save the note.' });
    } finally {
      setSavingNote(false);
    }
  }

  const meta = confirmAction ? ACTION_META[confirmAction] : null;
  const isLive = me?.mode === 'live';
  const stripePrefix = isLive ? '' : 'test/';

  const events = useMemo(() => {
    const list = order?.events || [];
    return [...list].sort((a, b) => {
      const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return diff !== 0 ? diff : (b.id || 0) - (a.id || 0);
    });
  }, [order]);

  if (loading && !order) {
    return (
      <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1280, mx: 'auto' }}>
        <Title title="Order" />
        <LoadingBlock label="Loading order…" minHeight={320} />
      </Box>
    );
  }

  if (!order) {
    return (
      <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1280, mx: 'auto' }}>
        <Title title="Order" />
        <PageHeader
          eyebrow="Order"
          title="Order not found"
          actions={
            <Button component={Link} to="/orders" variant="outlined" color="secondary" startIcon={<ArrowBackRoundedIcon />}>
              Back to orders
            </Button>
          }
        />
        <ErrorBlock message={error || 'This order does not exist.'} onRetry={reload} />
      </Box>
    );
  }

  const ref = orderRef(order);
  const canCancel = order.paymentStatus === 'pending';
  const canShip = order.paymentStatus === 'paid' && order.fulfillmentStatus === 'unfulfilled';
  const canRestock = order.paymentStatus === 'refunded' && !order.restockedAt;
  const paymentUrl = order.stripePaymentIntent ? `https://dashboard.stripe.com/${stripePrefix}payments/${order.stripePaymentIntent}` : null;
  const hasStripeSession = Boolean(order.stripeSessionId) && !String(order.stripeSessionId).startsWith('hold_');
  const sessionUrl = hasStripeSession ? `https://dashboard.stripe.com/${stripePrefix}checkout/sessions/${order.stripeSessionId}` : null;
  const stripeStatusLabel = me?.mode === 'live' ? 'Live Stripe' : me?.mode === 'test' ? 'Stripe test mode' : 'Stripe not configured';
  const address = fullAddress(order.shipping);
  const hasActions = canCancel || canShip || canRestock;
  const itemCount = (order.items || []).reduce((sum, item) => sum + (Number(item.qty) || 0), 0);

  return (
    <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1280, mx: 'auto' }}>
      <Title title={`Order ${ref}`} />
      <PageHeader
        eyebrow="Order"
        title={ref}
        subtitle={`${itemCount} item${itemCount === 1 ? '' : 's'} · Created ${formatDate(order.createdAt)}`}
        actions={
          <>
            <Button component={Link} to="/orders" variant="outlined" color="secondary" startIcon={<ArrowBackRoundedIcon />}>
              Orders
            </Button>
            <Tooltip title="Refresh order">
              <span>
                <IconButton
                  onClick={reload}
                  disabled={loading}
                  aria-label="Refresh order"
                  sx={{ color: colors.cream, border: `1px solid ${colors.lineStrong}`, borderRadius: '999px', width: 40, height: 40 }}
                >
                  {loading ? <CircularProgress size={16} color="inherit" /> : <RefreshRoundedIcon sx={{ fontSize: 19 }} />}
                </IconButton>
              </span>
            </Tooltip>
            {canCancel ? (
              <Button variant="outlined" color="error" startIcon={<CancelRoundedIcon />} onClick={() => setConfirmAction('cancel_hold')} disabled={Boolean(actionBusy)}>
                Cancel hold
              </Button>
            ) : null}
            {canShip ? (
              <Button variant="contained" startIcon={<LocalShippingRoundedIcon />} onClick={() => setConfirmAction('mark_shipped')} disabled={Boolean(actionBusy)}>
                Mark shipped
              </Button>
            ) : null}
            {canRestock ? (
              <Button variant="outlined" color="secondary" startIcon={<UndoRoundedIcon />} onClick={() => setConfirmAction('restock')} disabled={Boolean(actionBusy)}>
                Return to stock
              </Button>
            ) : null}
          </>
        }
      />

      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mb: 3 }}>
        <PaymentChip status={order.paymentStatus} size="large" />
        <FulfillmentChip status={order.fulfillmentStatus} size="large" />
        {order.needsAttention ? <AttentionPill size="large" /> : null}
        {order.restockedAt ? <Pill label="Stock returned" tone="green" /> : null}
        {order.amountRefundedOre > 0 ? <Pill label={`Refunded ${formatMoney(order.amountRefundedOre)}`} tone="purple" /> : null}
        {!hasActions && order.paymentStatus === 'paid' && order.fulfillmentStatus === 'shipped' ? (
          <Typography sx={{ color: colors.muted, fontSize: '0.82rem', ml: 0.5 }}>This order is complete. Refunds are made in the Stripe Dashboard.</Typography>
        ) : null}
      </Box>

      {error ? <ErrorBlock message={error} onRetry={reload} /> : null}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.6fr 1fr' }, gap: 2.5, alignItems: 'start' }}>
        <Box sx={{ display: 'grid', gap: 2.5, minWidth: 0 }}>
          <Panel sx={{ p: 0, overflow: 'hidden' }}>
            <Box sx={{ px: 2.5, pt: 2.2, pb: 1.2, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 2 }}>
              <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem' }}>
                Items
              </Typography>
              <Typography sx={{ color: colors.muted, fontSize: '0.8rem' }}>
                {itemCount} unit{itemCount === 1 ? '' : 's'}
              </Typography>
            </Box>
            <Box className="ns-scroll">
              <Table size="small" sx={{ minWidth: 560 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Product</TableCell>
                    <TableCell>SKU</TableCell>
                    <TableCell align="right">Unit</TableCell>
                    <TableCell align="center">Qty</TableCell>
                    <TableCell align="right">Line total</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(order.items || []).map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <Typography sx={{ fontWeight: 600, fontSize: '0.9rem', color: colors.cream }}>{item.name}</Typography>
                        {item.variantLabel ? (
                          <Box sx={{ mt: 0.4 }}>
                            <Pill label={item.variantLabel} tone="gold" />
                          </Box>
                        ) : null}
                      </TableCell>
                      <TableCell sx={{ color: colors.muted, fontSize: '0.8rem' }}>{item.sku || '—'}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap', color: colors.muted }}>{formatMoney(item.unitPriceOre)}</TableCell>
                      <TableCell align="center" sx={{ fontWeight: 700 }}>{item.qty}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{formatMoney(item.lineTotalOre)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
            <Box sx={{ px: 2.5, py: 2, borderTop: `1px solid ${colors.line}`, background: 'rgba(11,11,11,0.25)' }}>
              <Box sx={{ maxWidth: 360, ml: 'auto' }}>
                <MetricRow label="Subtotal" value={formatMoney(order.subtotalOre)} />
                <MetricRow label="Shipping" value={order.shippingOre === 0 ? 'Free' : formatMoney(order.shippingOre)} />
                <MetricRow label="VAT included" value={order.taxOre === null || order.taxOre === undefined ? 'Shown after payment' : formatMoney(order.taxOre)} />
                <Box sx={{ borderTop: `1px solid ${colors.line}`, my: 0.8 }} />
                <MetricRow label="Total" value={formatMoney(order.totalOre)} strong />
                {order.amountPaidOre !== null && order.amountPaidOre !== undefined ? (
                  <MetricRow label="Paid" value={formatMoney(order.amountPaidOre)} />
                ) : null}
                {order.amountRefundedOre > 0 ? (
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.7 }}>
                    <Typography sx={{ color: '#d4b5ff', fontSize: '0.86rem' }}>Refunded</Typography>
                    <Typography sx={{ color: '#d4b5ff', fontWeight: 700, whiteSpace: 'nowrap' }}>−{formatMoney(order.amountRefundedOre)}</Typography>
                  </Box>
                ) : null}
              </Box>
            </Box>
          </Panel>

          <Panel>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 1 }}>
              <Box>
                <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem' }}>
                  Internal note
                </Typography>
                <Typography sx={{ color: colors.muted, fontSize: '0.8rem' }}>Only the shop team can see this. The customer never sees it.</Typography>
              </Box>
              {noteDirty ? <Pill label="Unsaved" tone="gold" /> : null}
            </Box>
            <TextField
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setNoteDirty(e.target.value !== (order.note || ''));
              }}
              placeholder="For example: packed with a signed card, sent with PostNord, tracking number…"
              multiline
              minRows={3}
              fullWidth
              disabled={savingNote}
            />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1.5 }}>
              <Button
                variant="contained"
                size="small"
                startIcon={savingNote ? <CircularProgress size={14} color="inherit" /> : <SaveRoundedIcon />}
                onClick={saveNote}
                disabled={!noteDirty || savingNote}
              >
                {savingNote ? 'Saving…' : 'Save note'}
              </Button>
            </Box>
          </Panel>

          <Panel>
            <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 0.3 }}>
              Audit trail
            </Typography>
            <Typography sx={{ color: colors.muted, fontSize: '0.8rem', mb: 1.5 }}>What happened to this order, newest first.</Typography>
            {events.length === 0 ? (
              <Typography sx={{ color: colors.muted, fontSize: '0.86rem' }}>No events recorded yet.</Typography>
            ) : (
              <Box sx={{ display: 'grid', gap: 0 }}>
                {events.map((event, index) => (
                  <Box
                    key={event.id ?? `${event.type}-${index}`}
                    sx={{ display: 'flex', gap: 1.5, alignItems: 'flex-start', py: 1.15, borderBottom: index === events.length - 1 ? 0 : `1px solid ${colors.line}` }}
                  >
                    <Box sx={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: eventColor(event.type), mt: 0.7, flexShrink: 0, boxShadow: `0 0 0 3px ${eventColor(event.type)}22` }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontSize: '0.86rem', fontWeight: 600, color: colors.cream }}>
                        {titleCase(event.type)}
                      </Typography>
                      {event.detail ? (
                        <Typography sx={{ fontSize: '0.8rem', color: colors.muted, mt: 0.2, overflowWrap: 'anywhere' }}>{event.detail}</Typography>
                      ) : null}
                    </Box>
                    <Typography sx={{ fontSize: '0.76rem', color: colors.faint, whiteSpace: 'nowrap', pt: 0.2 }}>{formatDate(event.createdAt)}</Typography>
                  </Box>
                ))}
              </Box>
            )}
          </Panel>
        </Box>

        <Box sx={{ display: 'grid', gap: 2.5, minWidth: 0 }}>
          <Panel>
            <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 1.2 }}>
              Customer
            </Typography>
            <Box sx={{ display: 'grid', gap: 0.3, mb: 1.6 }}>
              <Typography sx={{ fontWeight: 600, fontSize: '0.92rem' }}>{order.name || 'Name not provided'}</Typography>
              {order.email ? (
                <Typography component="a" href={`mailto:${order.email}`} sx={{ color: colors.gold, fontSize: '0.86rem', textDecoration: 'none', overflowWrap: 'anywhere', '&:hover': { textDecoration: 'underline' } }}>
                  {order.email}
                </Typography>
              ) : (
                <Typography sx={{ color: colors.muted, fontSize: '0.86rem' }}>Email not provided yet</Typography>
              )}
            </Box>
            <Box sx={{ borderTop: `1px solid ${colors.line}`, pt: 1.4 }}>
              <Typography sx={{ color: colors.muted, fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', mb: 0.8 }}>
                Shipping address
              </Typography>
              {address ? (
                <Typography component="pre" sx={{ m: 0, fontFamily: 'inherit', fontSize: '0.88rem', lineHeight: 1.65, color: colors.cream, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {address}
                </Typography>
              ) : (
                <Typography sx={{ color: colors.muted, fontSize: '0.86rem' }}>Stripe collects the address at checkout. It appears here after the customer pays.</Typography>
              )}
            </Box>
          </Panel>

          <Panel>
            <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 1.2 }}>
              Payment &amp; timeline
            </Typography>
            <StripeLinkRow label="Stripe Checkout Session" value={hasStripeSession ? order.stripeSessionId : null} url={sessionUrl} onCopy={copyValue} />
            <StripeLinkRow label="Stripe Payment Intent" value={order.stripePaymentIntent} url={paymentUrl} onCopy={copyValue} />
            <Box sx={{ mt: 1.2 }}>
              <InfoLine label="Order number">#{order.id}</InfoLine>
              <InfoLine label="Created">{formatDate(order.createdAt)}</InfoLine>
              {order.paidAt ? <InfoLine label="Paid">{formatDate(order.paidAt)}</InfoLine> : null}
              {order.shippedAt ? <InfoLine label="Shipped">{formatDate(order.shippedAt)}</InfoLine> : null}
              {order.paymentStatus === 'pending' && order.holdExpiresAt ? <InfoLine label="Hold expires">{formatDate(order.holdExpiresAt)}</InfoLine> : null}
              {order.restockedAt ? <InfoLine label="Stock returned">{formatDate(order.restockedAt)}</InfoLine> : null}
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.6 }}>
              <Pill label={stripeStatusLabel} tone={isLive ? 'green' : 'red'} />
              {order.fulfillmentStatus === 'shipped' ? <Pill label="Shipped" tone="green" /> : null}
              {order.needsAttention ? <Pill label="Needs attention" tone="red" /> : null}
            </Box>
            {order.needsAttention ? (
              <Typography sx={{ color: '#ffb3ac', fontSize: '0.8rem', mt: 1.5, lineHeight: 1.6 }}>
                A late payment arrived after the stock hold expired and there was not enough stock to reserve it again. Refund the payment in Stripe or source the item by hand.
              </Typography>
            ) : null}
            <Typography sx={{ color: colors.faint, fontSize: '0.76rem', mt: 1.6, lineHeight: 1.6 }}>
              Refunds are made in the Stripe Dashboard from the payment link above. The order updates here when Stripe sends the refund webhook.
            </Typography>
          </Panel>
        </Box>
      </Box>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={meta?.title || ''}
        message={meta?.message || ''}
        confirmLabel={meta?.confirmLabel || 'Confirm'}
        confirmColor={meta?.confirmColor || 'primary'}
        busy={Boolean(actionBusy)}
        onConfirm={() => runAction(confirmAction)}
        onCancel={() => {
          if (!actionBusy) setConfirmAction(null);
        }}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
