import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Title } from 'react-admin';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import CloudUploadRoundedIcon from '@mui/icons-material/CloudUploadRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded';
import { ConfirmDialog, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill, Toast } from '../components/ui.jsx';
import { deleteProduct, fetchList, request, uploadImage } from '../api.js';
import { colors } from '../theme.js';
import { dkkToOre, oreToDkkInput, slugify } from '../format.js';

const DEFAULT_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const DEFAULT_CATEGORIES = ['Music', 'Apparel', 'Books', 'Art', 'Caps', 'Mugs', 'Accessories', 'Posters'];
const BADGE_SUGGESTIONS = ['New', 'Best Seller', 'Sale', 'Limited', 'Staff Pick', 'Restock'];

let rowSeq = 0;
function newKey() {
  rowSeq += 1;
  return `row-${rowSeq}-${Date.now()}`;
}

function makeRow(overrides = {}) {
  return {
    key: newKey(),
    id: undefined,
    label: null,
    sku: '',
    stock: '0',
    baseStock: undefined,
    ...overrides,
  };
}

function emptyForm() {
  return {
    name: '',
    slug: '',
    description: '',
    category: '',
    badge: '',
    active: true,
    sortOrder: '0',
    priceDkk: '',
    compareDkk: '',
    imageKey: '',
    imageUrl: '',
    hasOptions: false,
    variants: [makeRow()],
  };
}

function recordToForm(record) {
  const activeVariants = (record.variants || []).filter((v) => v.active !== false);
  const hasOptions = activeVariants.some((v) => v.label !== null && v.label !== undefined && v.label !== '');
  let variants;
  if (hasOptions) {
    variants = activeVariants
      .filter((v) => v.label)
      .map((v, index) => makeRow({ id: v.id, label: v.label, sku: v.sku || '', stock: String(v.stock ?? 0), baseStock: Number(v.stock ?? 0) }));
  } else {
    const single = activeVariants[0] || record.variants?.[0];
    variants = [makeRow({ id: single?.id, label: null, sku: single?.sku || '', stock: String(single?.stock ?? 0), baseStock: Number(single?.stock ?? 0) })];
  }
  return {
    name: record.name || '',
    slug: record.slug || '',
    description: record.description || '',
    category: record.category || '',
    badge: record.badge || '',
    active: Boolean(record.active),
    sortOrder: String(record.sortOrder ?? 0),
    priceDkk: oreToDkkInput(record.priceOre),
    compareDkk: record.compareAtPriceOre === null || record.compareAtPriceOre === undefined ? '' : oreToDkkInput(record.compareAtPriceOre),
    imageKey: record.imageKey || '',
    imageUrl: record.imageUrl || '',
    hasOptions,
    variants,
  };
}

function validate(form) {
  const errors = {};
  const variantErrors = {};

  if (!form.name.trim()) errors.name = 'Enter a product name.';
  const slug = form.slug.trim();
  if (!slug) errors.slug = 'Enter a URL slug.';
  else if (!/^[a-z0-9-]+$/.test(slug)) errors.slug = 'Use only lowercase letters, numbers and hyphens.';

  const priceOre = dkkToOre(form.priceDkk);
  if (priceOre === null) errors.priceDkk = 'Enter a valid price in DKK, for example 139.';
  else if (priceOre > 10000000) errors.priceDkk = 'The price can be at most 100 000 kr.';

  let compareOre = null;
  if (String(form.compareDkk).trim() !== '') {
    compareOre = dkkToOre(form.compareDkk);
    if (compareOre === null) errors.compareDkk = 'Enter a valid amount, or leave it empty.';
    else if (compareOre > 10000000) errors.compareDkk = 'The compare-at price can be at most 100 000 kr.';
  }

  if (!/^\d+$/.test(String(form.sortOrder).trim())) errors.sortOrder = 'Use a whole number. Lower numbers come first.';

  let hasVariantErrors = false;
  if (form.hasOptions) {
    if (!form.variants.length) {
      errors.variants = 'Add at least one size or option.';
      hasVariantErrors = true;
    }
    const seen = new Set();
    form.variants.forEach((v) => {
      const rowError = {};
      const label = String(v.label || '').trim();
      if (!label) rowError.label = 'Enter a name, for example M or One size.';
      else if (seen.has(label.toLowerCase())) rowError.label = 'This option name is already used.';
      else seen.add(label.toLowerCase());
      if (!/^\d+$/.test(String(v.stock).trim()) || Number(v.stock) > 100000) rowError.stock = 'Use 0–100000.';
      if (Object.keys(rowError).length) {
        variantErrors[v.key] = rowError;
        hasVariantErrors = true;
      }
    });
    if (hasVariantErrors) errors.variants = 'Check the highlighted stock rows.';
  } else {
    const single = form.variants[0];
    if (!single || !/^\d+$/.test(String(single.stock).trim()) || Number(single.stock) > 100000) {
      errors.variants = 'Stock must be a whole number from 0 to 100000.';
      if (single) variantErrors[single.key] = { stock: 'Use 0–100000.' };
      hasVariantErrors = true;
    }
  }

  return { errors, variantErrors, priceOre, compareOre, hasVariantErrors };
}

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file is not a readable image.'));
    };
    img.src = url;
  });
}

async function optimiseImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Use a JPEG, PNG or WebP photo.');
  }
  const img = await readImageFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) throw new Error('That image has no size. Try another file.');
  const max = 1600;
  const scale = Math.min(1, max / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare the photo in this browser.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86));
  if (!blob) throw new Error('Could not prepare the photo. Try another file.');
  return new File([blob], 'product.webp', { type: 'image/webp' });
}

export default function ProductEdit() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState(() => emptyForm());
  const [baseline, setBaseline] = useState(() => JSON.stringify(emptyForm()));
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState(0);
  const [errors, setErrors] = useState({});
  const [variantErrors, setVariantErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [slugTouched, setSlugTouched] = useState(isEdit);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [savedSizedRows, setSavedSizedRows] = useState([]);
  const [toast, setToast] = useState(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef(null);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const dirty = useMemo(() => JSON.stringify(form) !== baseline, [form, baseline]);

  useEffect(() => {
    try {
      const flash = sessionStorage.getItem('ns_flash');
      if (flash) {
        sessionStorage.removeItem('ns_flash');
        setToast({ severity: 'success', message: flash });
      }
    } catch {
      /* ignore storage errors */
    }
  }, []);

  useEffect(() => {
    let alive = true;
    fetchList('products', { pagination: { page: 1, perPage: 500 }, sort: { field: 'category', order: 'ASC' }, filter: {} })
      .then(({ data }) => {
        if (!alive) return;
        const unique = Array.from(new Set([...DEFAULT_CATEGORIES, ...data.map((p) => p.category).filter(Boolean)]));
        setCategories(unique.sort((a, b) => a.localeCompare(b)));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    if (!isEdit) {
      const initial = emptyForm();
      setForm(initial);
      setBaseline(JSON.stringify(initial));
      setRecord(null);
      setSlugTouched(false);
      setLoading(false);
      setLoadError('');
      setErrors({});
      setVariantErrors({});
      setFormError('');
      setTab(0);
      setSavedSizedRows([]);
      return () => {
        alive = false;
      };
    }
    setLoading(true);
    setLoadError('');
    setFormError('');
    request(`/api/admin/products/${id}`)
      .then((data) => {
        if (!alive) return;
        const next = recordToForm(data);
        setRecord(data);
        setForm(next);
        setBaseline(JSON.stringify(next));
        setSlugTouched(true);
        setErrors({});
        setVariantErrors({});
        setSavedSizedRows([]);
      })
      .catch((e) => {
        if (alive) setLoadError(e.message || 'Could not load this product.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id, isEdit, tick]);

  useEffect(() => {
    if (!dirty || saving) return undefined;
    const handler = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, saving]);

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFormError('');
  }

  function handleNameChange(value) {
    setForm((current) => ({
      ...current,
      name: value,
      slug: slugTouched ? current.slug : slugify(value),
    }));
    setErrors((current) => ({ ...current, name: undefined, slug: undefined }));
    setFormError('');
  }

  function setVariantField(key, field, value) {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((v) => (v.key === key ? { ...v, [field]: value } : v)),
    }));
    setVariantErrors((current) => {
      if (!current[key]) return current;
      const row = { ...current[key] };
      delete row[field];
      const next = { ...current };
      if (Object.keys(row).length) next[key] = row;
      else delete next[key];
      return next;
    });
    setErrors((current) => ({ ...current, variants: undefined }));
    setFormError('');
  }

  function toggleOptions(checked) {
    setErrors((current) => ({ ...current, variants: undefined }));
    setVariantErrors({});
    setForm((current) => {
      if (checked) {
        const labelled = current.variants.filter((v) => v.label);
        let variants;
        if (labelled.length) {
          variants = labelled;
        } else if (savedSizedRows.length) {
          variants = savedSizedRows.map((v) => ({ ...v, key: newKey() }));
        } else {
          const single = current.variants[0];
          const baseStock = String(single?.stock ?? '0');
          const baseSku = (single?.sku || '').trim();
          variants = DEFAULT_SIZES.map((label) =>
            makeRow({ label, sku: baseSku ? `${baseSku}-${label}` : '', stock: baseStock })
          );
        }
        return { ...current, hasOptions: true, variants };
      }
      const labelled = current.variants.filter((v) => v.label);
      if (labelled.length) setSavedSizedRows(labelled);
      const first = current.variants[0];
      return {
        ...current,
        hasOptions: false,
        variants: [
          makeRow({
            id: first && !first.label ? first.id : undefined,
            label: null,
            sku: first?.sku || '',
            stock: String(first?.stock ?? '0'),
          }),
        ],
      };
    });
  }

  function addVariantRow() {
    const used = new Set(form.variants.map((v) => String(v.label || '').trim().toLowerCase()));
    const suggestion = DEFAULT_SIZES.find((size) => !used.has(size.toLowerCase())) || '';
    setForm((current) => ({
      ...current,
      variants: [...current.variants, makeRow({ label: suggestion, stock: '0' })],
    }));
  }

  function removeVariantRow(key) {
    setForm((current) => ({
      ...current,
      variants: current.variants.length > 1 ? current.variants.filter((v) => v.key !== key) : current.variants,
    }));
    setVariantErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function handleFile(file) {
    if (!file || uploading) return;
    setUploading(true);
    setFormError('');
    try {
      setUploadStage('Optimising photo…');
      const prepared = await optimiseImage(file);
      setUploadStage('Uploading photo…');
      const uploaded = await uploadImage(prepared);
      setForm((current) => ({ ...current, imageKey: uploaded.key, imageUrl: uploaded.url }));
      setToast({ severity: 'success', message: 'Photo uploaded. Save the product to keep it.' });
    } catch (e) {
      setToast({ severity: 'error', message: e.message || 'Could not upload the photo.' });
    } finally {
      setUploading(false);
      setUploadStage('');
    }
  }

  function onDrop(event) {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  }

  async function handleSave() {
    if (saving || uploading) return;
    const result = validate(form);
    setErrors(result.errors);
    setVariantErrors(result.variantErrors);
    setFormError('');
    const hasDetailErrors = ['name', 'slug', 'priceDkk', 'compareDkk', 'sortOrder'].some((k) => result.errors[k]);
    if (hasDetailErrors || result.hasVariantErrors || result.errors.variants) {
      if (result.hasVariantErrors || result.errors.variants) setTab(1);
      else setTab(0);
      setToast({ severity: 'error', message: 'Check the highlighted fields before saving.' });
      return;
    }

    const withBase = (row, v) => (v.baseStock !== undefined && v.baseStock !== null ? { ...row, baseStock: v.baseStock } : row);
    const variants = form.hasOptions
      ? form.variants.map((v, index) => withBase({
          ...(v.id ? { id: v.id } : {}),
          label: v.label.trim(),
          sku: v.sku.trim() || null,
          stock: parseInt(v.stock, 10),
          sortOrder: index + 1,
          active: true,
        }, v))
      : [
          withBase({
            ...(form.variants[0]?.id ? { id: form.variants[0].id } : {}),
            label: null,
            sku: (form.variants[0]?.sku || '').trim() || null,
            stock: parseInt(form.variants[0]?.stock || '0', 10),
            sortOrder: 0,
            active: true,
          }, form.variants[0] || {}),
        ];

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      description: form.description.trim(),
      category: form.category.trim(),
      badge: form.badge.trim(),
      priceOre: result.priceOre,
      compareAtPriceOre: result.compareOre,
      imageKey: form.imageKey || null,
      active: Boolean(form.active),
      sortOrder: parseInt(form.sortOrder, 10),
      variants,
    };

    setSaving(true);
    try {
      if (isEdit) {
        const saved = await request(`/api/admin/products/${id}`, { method: 'PUT', body: payload });
        const next = recordToForm(saved);
        setRecord(saved);
        setForm(next);
        setBaseline(JSON.stringify(next));
        setSavedSizedRows([]);
        setVariantErrors({});
        setToast({ severity: 'success', message: 'Product saved.' });
      } else {
        const saved = await request('/api/admin/products', { method: 'POST', body: payload });
        try {
          sessionStorage.setItem('ns_flash', 'Product created. You can keep editing it here.');
        } catch {
          /* ignore storage errors */
        }
        navigate(`/products/${saved.id}`, { replace: true });
      }
    } catch (e) {
      const message = e.message || 'Could not save the product.';
      if (e.status === 409) {
        if (/slug/i.test(message) || e.code === 'slug_taken') {
          setErrors((current) => ({ ...current, slug: message }));
          setTab(0);
        } else {
          setFormError(message);
        }
      } else if (e.status === 400 && /slug/i.test(message)) {
        setErrors((current) => ({ ...current, slug: message }));
        setTab(0);
      } else {
        setFormError(message);
      }
      setToast({ severity: 'error', message });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!record || deleting) return;
    setDeleting(true);
    try {
      const result = await deleteProduct(record.id);
      try {
        sessionStorage.setItem(
          'ns_flash',
          result?.archived
            ? `${record.name} was archived. Existing orders keep their history.`
            : `${record.name} was deleted.`
        );
      } catch {
        /* ignore storage errors */
      }
      setDeleteOpen(false);
      navigate('/products');
    } catch (e) {
      setDeleteOpen(false);
      setToast({ severity: 'error', message: e.message || 'Could not delete the product.' });
    } finally {
      setDeleting(false);
    }
  }

  function handleBack() {
    if (dirty) setLeaveOpen(true);
    else navigate('/products');
  }

  const archiveOnDelete = (record?.orderCount || 0) > 0;
  const categoryOptions = useMemo(() => categories, [categories]);

  if (loading && isEdit) {
    return (
      <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1120, mx: 'auto' }}>
        <Title title="Edit product" />
        <LoadingBlock label="Loading product…" minHeight={320} />
      </Box>
    );
  }

  if (loadError) {
    return (
      <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1120, mx: 'auto' }}>
        <Title title="Product" />
        <PageHeader
          eyebrow="Catalogue"
          title="Product"
          actions={
            <Button component={Link} to="/products" variant="outlined" color="secondary" startIcon={<ArrowBackRoundedIcon />}>
              Back to products
            </Button>
          }
        />
        <ErrorBlock message={loadError} onRetry={reload} />
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1120, mx: 'auto' }}>
      <Title title={isEdit ? 'Edit product' : 'New product'} />
      <PageHeader
        eyebrow={isEdit ? `Product #${id}` : 'Catalogue'}
        title={isEdit ? form.name || 'Edit product' : 'New product'}
        subtitle={
          isEdit
            ? 'Change details, price, photo and stock. Save to publish the changes.'
            : 'Add the basics and stock first. You can upload a photo and change anything later.'
        }
        actions={
          <>
            <Button variant="outlined" color="secondary" startIcon={<ArrowBackRoundedIcon />} onClick={handleBack}>
              Back
            </Button>
            <Button
              variant="contained"
              onClick={handleSave}
              disabled={saving || uploading}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveRoundedIcon />}
            >
              {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create product'}
            </Button>
          </>
        }
      />

      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2, mb: 1.5 }}>
        {dirty ? <Pill label="Unsaved changes" tone="gold" /> : isEdit ? <Pill label="All changes saved" tone="green" /> : null}
        {form.slug ? <Typography sx={{ color: colors.faint, fontSize: '0.78rem' }}>Public link: /product?slug={form.slug}</Typography> : null}
      </Box>

      <Box sx={{ borderBottom: `1px solid ${colors.line}`, mb: 2.5 }}>
        <Tabs value={tab} onChange={(_, value) => setTab(value)} aria-label="Product sections">
          <Tab icon={<TuneRoundedIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="Details" />
          <Tab icon={<PhotoCameraRoundedIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="Photo & stock" />
        </Tabs>
      </Box>

      {formError ? (
        <Alert severity="error" sx={{ mb: 2.5 }} onClose={() => setFormError('')}>
          {formError}
        </Alert>
      ) : null}

      {tab === 0 ? (
        <Panel>
          <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 0.5 }}>
            Product details
          </Typography>
          <Typography sx={{ color: colors.muted, fontSize: '0.84rem', mb: 2.5 }}>
            These words and prices appear in the shop. Prices are in Danish kroner and include VAT.
          </Typography>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField
              label="Product name"
              value={form.name}
              onChange={(e) => handleNameChange(e.target.value)}
              error={Boolean(errors.name)}
              helperText={errors.name || 'Shown as the product title.'}
              required
              fullWidth
              sx={{ gridColumn: { xs: 'auto', sm: '1 / -1' } }}
            />

            <TextField
              label="URL slug"
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                setField('slug', e.target.value.toLowerCase().replace(/\s+/g, '-'));
              }}
              error={Boolean(errors.slug)}
              helperText={errors.slug || 'Lowercase letters, numbers and hyphens. Used in the product link.'}
              required
              fullWidth
              slotProps={{ htmlInput: { spellCheck: false } }}
              sx={{ gridColumn: { xs: 'auto', sm: '1 / -1' } }}
            />

            <TextField
              label="Description"
              value={form.description}
              onChange={(e) => setField('description', e.target.value)}
              multiline
              minRows={5}
              fullWidth
              helperText="Tell the story of the item: materials, track list, size notes, edition details."
              sx={{ gridColumn: { xs: 'auto', sm: '1 / -1' } }}
            />

            <Autocomplete
              freeSolo
              options={categoryOptions}
              value={form.category}
              inputValue={form.category}
              onChange={(_, value) => setField('category', value ? String(value) : '')}
              onInputChange={(_, value) => setField('category', value || '')}
              selectOnFocus
              clearOnBlur={false}
              handleHomeEndKeys
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Category"
                  helperText="Pick a suggestion or type a new one, for example Caps or Mugs."
                />
              )}
            />

            <Autocomplete
              freeSolo
              options={BADGE_SUGGESTIONS}
              value={form.badge}
              inputValue={form.badge}
              onChange={(_, value) => setField('badge', value ? String(value) : '')}
              onInputChange={(_, value) => setField('badge', value || '')}
              selectOnFocus
              clearOnBlur={false}
              handleHomeEndKeys
              renderInput={(params) => (
                <TextField {...params} label="Badge (optional)" helperText="A small label on the product card, like New or Best Seller." />
              )}
            />

            <TextField
              label="Price"
              value={form.priceDkk}
              onChange={(e) => setField('priceDkk', e.target.value.replace(',', '.'))}
              error={Boolean(errors.priceDkk)}
              helperText={errors.priceDkk || 'What the customer pays. Example: 139 or 139,50.'}
              required
              fullWidth
              slotProps={{
                htmlInput: { inputMode: 'decimal' },
                input: { endAdornment: <Typography sx={{ color: colors.muted, fontSize: '0.82rem', ml: 1 }}>kr</Typography> },
              }}
            />

            <TextField
              label="Compare-at price (optional)"
              value={form.compareDkk}
              onChange={(e) => setField('compareDkk', e.target.value.replace(',', '.'))}
              error={Boolean(errors.compareDkk)}
              helperText={errors.compareDkk || 'Shown crossed out when it is higher than the price, for example before a sale.'}
              fullWidth
              slotProps={{
                htmlInput: { inputMode: 'decimal' },
                input: { endAdornment: <Typography sx={{ color: colors.muted, fontSize: '0.82rem', ml: 1 }}>kr</Typography> },
              }}
            />

            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, px: 1.8, py: 1.2, border: `1px solid ${colors.line}`, borderRadius: '8px', backgroundColor: 'rgba(11,11,11,0.35)' }}>
              <Box>
                <Typography sx={{ fontWeight: 600, fontSize: '0.88rem' }}>Live in the shop</Typography>
                <Typography sx={{ color: colors.muted, fontSize: '0.78rem' }}>
                  {form.active ? 'Customers can see and buy this product.' : 'Hidden. Customers cannot see or buy it.'}
                </Typography>
              </Box>
              <Switch checked={form.active} onChange={(e) => setField('active', e.target.checked)} color="success" inputProps={{ 'aria-label': 'Live in the shop' }} />
            </Box>

            <TextField
              label="Sort order"
              value={form.sortOrder}
              onChange={(e) => setField('sortOrder', e.target.value.replace(/[^\d-]/g, ''))}
              error={Boolean(errors.sortOrder)}
              helperText={errors.sortOrder || 'Lower numbers come first in the shop. Try 10, 20, 30…'}
              fullWidth
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 3 }}>
            <Button variant="outlined" color="secondary" onClick={() => setTab(1)} endIcon={<PhotoCameraRoundedIcon />}>
              Next: Photo &amp; stock
            </Button>
          </Box>
        </Panel>
      ) : (
        <Box sx={{ display: 'grid', gap: 2.5 }}>
          <Panel>
            <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 0.5 }}>
              Product photo
            </Typography>
            <Typography sx={{ color: colors.muted, fontSize: '0.84rem', mb: 2.5 }}>
              JPEG, PNG or WebP. The browser shrinks the photo to 1600 px on the long edge and turns it into WebP before upload (limit 5 MB).
            </Typography>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) handleFile(file);
              }}
            />

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '240px 1fr' }, gap: 2.5, alignItems: 'start' }}>
              <Box
                sx={{
                  width: '100%',
                  maxWidth: { xs: 280, sm: 240 },
                  aspectRatio: '1 / 1',
                  borderRadius: '12px',
                  border: `1px solid ${colors.line}`,
                  backgroundColor: '#0f0e0c',
                  overflow: 'hidden',
                  display: 'grid',
                  placeItems: 'center',
                  color: colors.faint,
                  position: 'relative',
                }}
              >
                {form.imageUrl ? (
                  <Box component="img" src={form.imageUrl} alt="Product photo preview" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <Box sx={{ textAlign: 'center', px: 2 }}>
                    <ImageRoundedIcon sx={{ fontSize: 40, mb: 0.5, opacity: 0.7 }} />
                    <Typography sx={{ fontSize: '0.78rem' }}>No photo yet</Typography>
                  </Box>
                )}
                {uploading ? (
                  <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', backgroundColor: 'rgba(11,11,11,0.72)', color: colors.gold }}>
                    <Box sx={{ textAlign: 'center' }}>
                      <CircularProgress size={26} sx={{ color: colors.gold }} />
                      <Typography sx={{ fontSize: '0.74rem', mt: 1, color: colors.cream }}>{uploadStage}</Typography>
                    </Box>
                  </Box>
                ) : null}
              </Box>

              <Box>
                <Box
                  className={`ns-dropzone${dragOver ? ' dragging' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-label="Upload product photo"
                  onClick={() => {
                    if (!uploading) fileInputRef.current?.click();
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  sx={{ pointerEvents: uploading ? 'none' : 'auto', opacity: uploading ? 0.6 : 1 }}
                >
                  <CloudUploadRoundedIcon sx={{ fontSize: 34, color: colors.gold, mb: 1 }} />
                  <Typography sx={{ fontWeight: 700, fontSize: '0.92rem', mb: 0.4 }}>
                    {form.imageUrl ? 'Replace the photo' : 'Drop a photo here, or click to choose'}
                  </Typography>
                  <Typography sx={{ color: colors.muted, fontSize: '0.8rem' }}>
                    {uploading ? uploadStage : 'A square photo looks best. It is resized and converted automatically.'}
                  </Typography>
                </Box>

                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
                  <Button
                    variant="outlined"
                    color="secondary"
                    size="small"
                    startIcon={<CloudUploadRoundedIcon />}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                  >
                    {form.imageUrl ? 'Choose another' : 'Choose photo'}
                  </Button>
                  {form.imageUrl ? (
                    <Button
                      variant="outlined"
                      color="error"
                      size="small"
                      startIcon={<DeleteOutlineRoundedIcon />}
                      onClick={() => {
                        setForm((current) => ({ ...current, imageKey: '', imageUrl: '' }));
                        setFormError('');
                      }}
                      disabled={uploading}
                    >
                      Remove photo
                    </Button>
                  ) : null}
                </Box>
                <Typography sx={{ color: colors.faint, fontSize: '0.76rem', mt: 1.5, lineHeight: 1.6 }}>
                  Uploaded photos are stored in your Cloudflare image bucket. If you replace a photo, save the product to keep the new one.
                </Typography>
              </Box>
            </Box>
          </Panel>

          <Panel>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2 }}>
              <Box sx={{ flex: 1, minWidth: 240 }}>
                <Typography component="h2" sx={{ fontFamily: '"Anton", Impact, sans-serif', fontWeight: 400, textTransform: 'uppercase', fontSize: '1.25rem', mb: 0.5 }}>
                  Stock &amp; options
                </Typography>
                <Typography sx={{ color: colors.muted, fontSize: '0.84rem' }}>
                  One single version is right for albums, books, posters and one-size items. Turn on options for T-shirts, caps or mugs in several sizes or colours. Each row has its own stock and SKU.
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, px: 1.6, py: 1, border: `1px solid ${colors.line}`, borderRadius: '10px', backgroundColor: 'rgba(11,11,11,0.35)' }}>
                <Typography sx={{ fontSize: '0.82rem', fontWeight: 600 }}>This product has sizes or options</Typography>
                <Switch
                  checked={form.hasOptions}
                  onChange={(e) => toggleOptions(e.target.checked)}
                  color="primary"
                  inputProps={{ 'aria-label': 'This product has sizes or options' }}
                />
              </Box>
            </Box>

            {errors.variants ? (
              <Alert severity="error" sx={{ mb: 2 }}>
                {errors.variants}
              </Alert>
            ) : null}

            <Box sx={{ display: 'grid', gap: 1.2 }}>
              {form.variants.map((v) => {
                const rowError = variantErrors[v.key] || {};
                return (
                  <Box
                    key={v.key}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '1fr 1fr', sm: form.hasOptions ? '1.35fr 0.8fr 1.25fr 40px' : '1.35fr 0.8fr 1.25fr 40px' },
                      gap: 1.2,
                      alignItems: 'flex-start',
                      p: 1.4,
                      border: `1px solid ${colors.line}`,
                      borderRadius: '10px',
                      backgroundColor: 'rgba(11,11,11,0.3)',
                    }}
                  >
                    <TextField
                      label={form.hasOptions ? 'Size or option' : 'Version'}
                      value={form.hasOptions ? v.label || '' : 'Single version'}
                      onChange={(e) => setVariantField(v.key, 'label', e.target.value)}
                      disabled={!form.hasOptions}
                      error={Boolean(rowError.label)}
                      helperText={rowError.label || (form.hasOptions ? 'Example: S, M, L, 50 ml, Black' : 'No picker is shown on the product page.')}
                      size="small"
                      fullWidth
                      sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' } }}
                    />
                    <TextField
                      label="Stock"
                      value={v.stock}
                      onChange={(e) => setVariantField(v.key, 'stock', e.target.value.replace(/[^\d]/g, ''))}
                      error={Boolean(rowError.stock)}
                      helperText={rowError.stock || 'Units ready to sell'}
                      size="small"
                      fullWidth
                      slotProps={{ htmlInput: { inputMode: 'numeric' } }}
                    />
                    <TextField
                      label="SKU (optional)"
                      value={v.sku}
                      onChange={(e) => setVariantField(v.key, 'sku', e.target.value)}
                      helperText="Your own stock code"
                      size="small"
                      fullWidth
                    />
                    <Box sx={{ pt: 0.5, display: 'flex', justifyContent: 'center' }}>
                      {form.hasOptions ? (
                        <Tooltip title={form.variants.length <= 1 ? 'Keep at least one row' : 'Remove this size or option'}>
                          <span>
                            <IconButton
                              size="small"
                              onClick={() => removeVariantRow(v.key)}
                              disabled={form.variants.length <= 1}
                              aria-label="Remove size or option"
                              sx={{ color: colors.muted, '&:hover': { color: '#ff8b80' } }}
                            >
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 19 }} />
                            </IconButton>
                          </span>
                        </Tooltip>
                      ) : null}
                    </Box>
                  </Box>
                );
              })}
            </Box>

            {form.hasOptions ? (
              <Button variant="outlined" color="secondary" startIcon={<AddRoundedIcon />} onClick={addVariantRow} sx={{ mt: 1.8 }}>
                Add size or option
              </Button>
            ) : null}

            <Typography sx={{ color: colors.faint, fontSize: '0.76rem', mt: 2, lineHeight: 1.6 }}>
              Stock 0 shows “Sold out” and blocks new orders for that row. Removing a row hides it from sale but keeps its past orders. Editing labels is safe because paid orders keep their own copy.
            </Typography>
          </Panel>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 1.5 }}>
            <Button variant="outlined" color="secondary" startIcon={<ArrowBackRoundedIcon />} onClick={() => setTab(0)}>
              Back to details
            </Button>
            <Button
              variant="contained"
              onClick={handleSave}
              disabled={saving || uploading}
              startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveRoundedIcon />}
            >
              {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create product'}
            </Button>
          </Box>
        </Box>
      )}

      {isEdit ? (
        <Panel sx={{ mt: 3, borderColor: 'rgba(226,58,46,0.35)', backgroundColor: 'rgba(226,58,46,0.045)' }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
            <Box sx={{ flex: 1, minWidth: 240 }}>
              <Typography sx={{ fontWeight: 700, color: '#ffb3ac', fontSize: '0.92rem' }}>Delete or archive this product</Typography>
              <Typography sx={{ color: colors.muted, fontSize: '0.82rem', mt: 0.3 }}>
                {archiveOnDelete
                  ? `It appears in ${record.orderCount} order${record.orderCount === 1 ? '' : 's'}, so it will be archived and hidden from the shop.`
                  : 'It has no orders, so it will be permanently deleted with its sizes and stock.'}
              </Typography>
            </Box>
            <Button variant="outlined" color="error" startIcon={<DeleteOutlineRoundedIcon />} onClick={() => setDeleteOpen(true)} disabled={saving || deleting}>
              {archiveOnDelete ? 'Archive product' : 'Delete product'}
            </Button>
          </Box>
        </Panel>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        title={archiveOnDelete ? 'Archive product?' : 'Delete product for good?'}
        message={
          archiveOnDelete
            ? `${record?.name || 'This product'} appears in ${record?.orderCount || 0} order${record?.orderCount === 1 ? '' : 's'}. It will be hidden from the shop, and its order history stays intact.`
            : `${record?.name || 'This product'} has no orders. It will be permanently deleted with its sizes and stock. This cannot be undone.`
        }
        confirmLabel={archiveOnDelete ? 'Archive product' : 'Delete for good'}
        confirmColor={archiveOnDelete ? 'primary' : 'error'}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deleting) setDeleteOpen(false);
        }}
      />

      <ConfirmDialog
        open={leaveOpen}
        title="Leave without saving?"
        message="You have unsaved changes on this product. If you leave now, those changes are lost."
        confirmLabel="Discard and leave"
        confirmColor="error"
        onConfirm={() => {
          setLeaveOpen(false);
          navigate('/products');
        }}
        onCancel={() => setLeaveOpen(false)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
