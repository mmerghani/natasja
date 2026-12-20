import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import MarkEmailReadRoundedIcon from '@mui/icons-material/MarkEmailReadRounded';
import { getMe, requestCode, verifyCode } from '../api.js';
import { colors } from '../theme.js';
import { validEmail } from '../format.js';

export default function Login({ onAuthed }) {
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef(null);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'code') {
      const timer = setTimeout(() => codeRef.current?.focus(), 120);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [step]);

  async function sendCode(targetEmail, { resend = false } = {}) {
    setError('');
    setInfo('');
    if (!validEmail(targetEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await requestCode(targetEmail.trim());
      setStep('code');
      setCooldown(30);
      setInfo(res?.message || `We sent a 6-digit sign-in code to ${targetEmail.trim()}.`);
      if (!resend) setCode('');
    } catch (e) {
      if (e.status === 503) {
        setError(e.message || 'Email login is not set up yet. Add the Resend API key first.');
      } else {
        setError(e.message || 'Could not send the code. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  function handleEmailSubmit(event) {
    event.preventDefault();
    sendCode(email);
  }

  async function handleCodeSubmit(event) {
    event.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    setBusy(true);
    try {
      await verifyCode(email.trim(), code);
      const me = await getMe();
      if (!me) {
        setError('The sign-in session was not saved. Check that cookies are allowed and try again.');
        return;
      }
      onAuthed(me);
    } catch (e) {
      setError(e.message || 'That code did not work. Try again.');
      setBusy(false);
    }
  }

  function backToEmail() {
    setStep('email');
    setCode('');
    setError('');
    setInfo('');
  }

  return (
    <Box className="ns-login">
      <Box className="ns-login-art">
        <div className="ns-tricolor" />
        <Box className="ns-login-art-top">
          <Box
            sx={{
              fontFamily: '"Anton", "Arial Narrow", Impact, sans-serif',
              fontSize: '1.6rem',
              letterSpacing: '0.05em',
              lineHeight: 1,
              color: colors.cream,
              display: 'flex',
              alignItems: 'baseline',
              gap: 0.8,
            }}
          >
            NATASJA
            <Box component="span" sx={{ color: colors.gold, fontSize: '0.9rem', letterSpacing: '0.12em' }}>
              SAAD
            </Box>
          </Box>
          <Box component="span" sx={{ color: colors.muted, fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', ml: 1 }}>
            Shop admin
          </Box>
        </Box>
        <Box className="ns-login-art-copy">
          <Typography component="h1">
            Run the shop.
            <br />
            Keep the <span>legacy</span> alive.
          </Typography>
          <p>Products, stock, orders and sales for the official Natasja Saad shop. One quiet place to manage it all.</p>
        </Box>
      </Box>

      <Box className="ns-login-panel">
        <Box className="ns-login-card">
          <span className="ns-eyebrow">Private area</span>
          {step === 'email' ? (
            <>
              <h2>Sign in</h2>
              <p>Enter your email. We send a 6-digit code to that inbox. No password to remember.</p>
              {error ? (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {error}
                </Alert>
              ) : null}
              <Box component="form" onSubmit={handleEmailSubmit} noValidate>
                <TextField
                  label="Email address"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  fullWidth
                  autoFocus
                  autoComplete="email"
                  placeholder="you@example.com"
                  disabled={busy}
                  sx={{ mb: 2 }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  fullWidth
                  disabled={busy}
                  endIcon={busy ? <CircularProgress size={16} color="inherit" /> : <ArrowForwardRoundedIcon />}
                  sx={{ py: 1.3 }}
                >
                  {busy ? 'Sending code…' : 'Send sign-in code'}
                </Button>
              </Box>
              <Typography sx={{ color: colors.faint, fontSize: '0.78rem', mt: 2.5, lineHeight: 1.6 }}>
                Only approved email addresses can sign in. Codes expire after 10 minutes.
              </Typography>
            </>
          ) : (
            <>
              <h2>Check your inbox</h2>
              <p>
                We sent a 6-digit code to <Box component="strong" sx={{ color: colors.cream }}>{email.trim()}</Box>. Enter it below to open the admin.
              </p>
              {info ? (
                <Alert severity="success" icon={<MarkEmailReadRoundedIcon fontSize="small" />} sx={{ mb: 2 }}>
                  {info}
                </Alert>
              ) : null}
              {error ? (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {error}
                </Alert>
              ) : null}
              <Box component="form" onSubmit={handleCodeSubmit} noValidate>
                <TextField
                  inputRef={codeRef}
                  className="ns-code-input"
                  label="6-digit code"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  fullWidth
                  autoComplete="one-time-code"
                  disabled={busy}
                  placeholder="••••••"
                  slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 6, pattern: '[0-9]*' } }}
                  sx={{ mb: 2 }}
                />
                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  fullWidth
                  disabled={busy || code.length !== 6}
                  endIcon={busy ? <CircularProgress size={16} color="inherit" /> : <ArrowForwardRoundedIcon />}
                  sx={{ py: 1.3 }}
                >
                  {busy ? 'Checking code…' : 'Open admin'}
                </Button>
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mt: 2.5 }}>
                <button type="button" className="ns-link-button" onClick={backToEmail} disabled={busy}>
                  <ArrowBackRoundedIcon sx={{ fontSize: 14, verticalAlign: '-2px', mr: 0.4 }} />
                  Use another email
                </button>
                <button
                  type="button"
                  className="ns-link-button"
                  onClick={() => sendCode(email, { resend: true })}
                  disabled={busy || cooldown > 0}
                >
                  {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Send a new code'}
                </button>
              </Box>
            </>
          )}
        </Box>
      </Box>
    </Box>
  );
}
