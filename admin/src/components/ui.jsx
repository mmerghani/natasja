import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Paper,
  Snackbar,
  Typography,
} from '@mui/material';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import { colors } from '../theme.js';

export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        gap: 2,
        mb: 3,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        {eyebrow ? (
          <Box sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.2em', textTransform: 'uppercase', color: colors.gold, mb: 1 }}>
            {eyebrow}
          </Box>
        ) : null}
        <Typography
          component="h1"
          sx={{
            fontFamily: '"Anton", "Arial Narrow", Impact, sans-serif',
            fontWeight: 400,
            textTransform: 'uppercase',
            fontSize: { xs: '2rem', sm: '2.5rem' },
            lineHeight: 1,
            letterSpacing: '0.01em',
            color: colors.cream,
            m: 0,
          }}
        >
          {title}
        </Typography>
        {subtitle ? (
          <Typography sx={{ color: colors.muted, mt: 1, maxWidth: 680, lineHeight: 1.55, fontSize: '0.92rem' }}>
            {subtitle}
          </Typography>
        ) : null}
      </Box>
      {actions ? (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>{actions}</Box>
      ) : null}
    </Box>
  );
}

export function Panel({ children, sx = {}, ...rest }) {
  return (
    <Paper
      variant="outlined"
      {...rest}
      sx={{
        backgroundColor: colors.card,
        borderColor: colors.line,
        borderRadius: '12px',
        p: { xs: 2, sm: 2.5 },
        minWidth: 0,
        ...sx,
      }}
    >
      {children}
    </Paper>
  );
}

const TONES = {
  gold: { color: '#f2b33d', bg: 'rgba(242,179,61,0.13)', border: 'rgba(242,179,61,0.38)' },
  green: { color: '#69d99a', bg: 'rgba(42,163,99,0.16)', border: 'rgba(42,163,99,0.42)' },
  red: { color: '#ff8b80', bg: 'rgba(226,58,46,0.16)', border: 'rgba(226,58,46,0.42)' },
  gray: { color: '#b9ad97', bg: 'rgba(185,173,151,0.1)', border: 'rgba(185,173,151,0.26)' },
  blue: { color: '#9db9ff', bg: 'rgba(122,167,255,0.14)', border: 'rgba(122,167,255,0.36)' },
  purple: { color: '#d4b5ff', bg: 'rgba(186,132,255,0.14)', border: 'rgba(186,132,255,0.36)' },
};

export function Pill({ label, tone = 'gray', icon = null, sx = {} }) {
  const t = TONES[tone] || TONES.gray;
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.6,
        px: 1.1,
        py: 0.32,
        borderRadius: 999,
        border: `1px solid ${t.border}`,
        backgroundColor: t.bg,
        color: t.color,
        fontSize: '0.68rem',
        fontWeight: 700,
        letterSpacing: '0.04em',
        lineHeight: 1.5,
        whiteSpace: 'nowrap',
        '& svg': { fontSize: 14 },
        ...sx,
      }}
    >
      {icon}
      {label}
    </Box>
  );
}

const PAYMENT_META = {
  pending: { label: 'Pending', tone: 'gold' },
  paid: { label: 'Paid', tone: 'green' },
  refunded: { label: 'Refunded', tone: 'purple' },
  expired: { label: 'Expired', tone: 'gray' },
  failed: { label: 'Failed', tone: 'red' },
};

export function PaymentChip({ status, size = 'small' }) {
  const meta = PAYMENT_META[status] || { label: status || 'Unknown', tone: 'gray' };
  return <Pill label={meta.label} tone={meta.tone} sx={size === 'large' ? { fontSize: '0.76rem', px: 1.4, py: 0.5 } : undefined} />;
}

const FULFILLMENT_META = {
  unfulfilled: { label: 'Unfulfilled', tone: 'gray' },
  shipped: { label: 'Shipped', tone: 'green' },
};

export function FulfillmentChip({ status, size = 'small' }) {
  const meta = FULFILLMENT_META[status] || { label: status || 'Unknown', tone: 'gray' };
  return <Pill label={meta.label} tone={meta.tone} sx={size === 'large' ? { fontSize: '0.76rem', px: 1.4, py: 0.5 } : undefined} />;
}

export function AttentionPill({ label = 'Needs attention', size = 'small' }) {
  return (
    <Pill
      label={label}
      tone="red"
      icon={<WarningAmberRoundedIcon />}
      sx={size === 'large' ? { fontSize: '0.76rem', px: 1.4, py: 0.5 } : undefined}
    />
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmColor = 'primary',
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Dialog open={open} onClose={busy ? undefined : onCancel} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontFamily: '"Anton", Impact, sans-serif', textTransform: 'uppercase', fontWeight: 400, letterSpacing: '0.03em', pb: 1 }}>
        {title}
      </DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ color: colors.muted, fontSize: '0.92rem', lineHeight: 1.6 }}>{message}</DialogContentText>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
        <Button onClick={onCancel} disabled={busy} color="secondary" variant="outlined">
          {cancelLabel}
        </Button>
        <Button onClick={onConfirm} disabled={busy} color={confirmColor} variant="contained">
          {busy ? <CircularProgress size={16} color="inherit" sx={{ mr: 1 }} /> : null}
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function LoadingBlock({ label = 'Loading…', minHeight = 220 }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight, gap: 1.5, color: colors.muted }}>
      <CircularProgress size={26} sx={{ color: colors.gold }} />
      <Typography variant="body2">{label}</Typography>
    </Box>
  );
}

export function ErrorBlock({ message, onRetry }) {
  return (
    <Alert
      severity="error"
      action={
        onRetry ? (
          <Button color="inherit" size="small" onClick={onRetry} startIcon={<RefreshRoundedIcon />}>
            Try again
          </Button>
        ) : null
      }
      sx={{ my: 1 }}
    >
      {message || 'Something went wrong.'}
    </Alert>
  );
}

export function EmptyBlock({ title, message, action, icon = null }) {
  return (
    <Box
      sx={{
        py: 6,
        px: 3,
        textAlign: 'center',
        border: `1px dashed ${colors.lineStrong}`,
        borderRadius: '12px',
        color: colors.muted,
      }}
    >
      {icon ? <Box sx={{ mb: 1, color: colors.gold, '& svg': { fontSize: 34 } }}>{icon}</Box> : null}
      <Typography sx={{ color: colors.cream, fontWeight: 700, mb: 0.5 }}>{title}</Typography>
      {message ? <Typography sx={{ fontSize: '0.88rem', mb: action ? 2 : 0 }}>{message}</Typography> : null}
      {action}
    </Box>
  );
}

export function Toast({ toast, onClose }) {
  return (
    <Snackbar
      open={Boolean(toast)}
      autoHideDuration={toast?.severity === 'error' ? 6000 : 3500}
      onClose={onClose}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
    >
      <Alert
        onClose={onClose}
        severity={toast?.severity || 'success'}
        variant="filled"
        sx={{ width: '100%', boxShadow: 6 }}
      >
        {toast?.message}
      </Alert>
    </Snackbar>
  );
}

export function MetricRow({ label, value, strong = false }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 2, py: 0.7 }}>
      <Typography component="span" sx={{ color: strong ? colors.cream : colors.muted, fontSize: strong ? '0.95rem' : '0.86rem', fontWeight: strong ? 700 : 400 }}>
        {label}
      </Typography>
      <Typography component="span" sx={{ color: strong ? colors.cream : colors.cream, fontSize: strong ? '1.05rem' : '0.9rem', fontWeight: strong ? 700 : 500, textAlign: 'right', whiteSpace: 'nowrap' }}>
        {value}
      </Typography>
    </Box>
  );
}
