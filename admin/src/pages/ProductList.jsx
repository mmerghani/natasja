import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Title } from 'react-admin';
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import { ConfirmDialog, EmptyBlock, ErrorBlock, LoadingBlock, PageHeader, Panel, Pill, Toast } from '../components/ui.jsx';
import { deleteProduct, exportUrl, fetchList, request } from '../api.js';
import { colors } from '../theme.js';
import { formatMoney, formatNumber } from '../format.js';

function toggleActivePayload(product, active) {
  const activeVariants = (product.variants || []).filter((v) => v.active !== false);
  const variants = (activeVariants.length ? activeVariants : product.variants || []).map((v, index) => ({
    id: v.id,
    label: v.label ?? null,
    sku: v.sku ?? null,
    stock: Number(v.stock) || 0,
    // Same value as stock: the server leaves stock untouched when this matches.
    baseStock: Number(v.stock) || 0,
    sortOrder: Number.isFinite(Number(v.sortOrder)) ? Number(v.sortOrder) : index,
    active: true,
  }));
  return {
    name: product.name,
    slug: product.slug,
    description: product.description || '',
    category: product.category || '',
    badge: product.badge || '',
    priceOre: product.priceOre,
    compareAtPriceOre: product.compareAtPriceOre ?? null,
    imageKey: product.imageKey || null,
    active,
    sortOrder: Number(product.sortOrder) || 0,
    variants,
  };
}

export default function ProductList() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStock = searchParams.get('stock') || '';
  const initialQ = searchParams.get('q') || '';
  const initialCategory = searchParams.get('category') || '';
  const initialActive = searchParams.get('active') || '';

  const [searchInput, setSearchInput] = useState(initialQ);
  const [q, setQ] = useState(initialQ);
  const [category, setCategory] = useState(initialCategory);
  const [active, setActive] = useState(initialActive);
  const [stock, setStock] = useState(initialStock);
  const [page, setPage] = useState(0);
  const [perPage, setPerPage] = useState(12);
  const [sort, setSort] = useState({ field: 'sortOrder', order: 'ASC' });
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [categories, setCategories] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState(null);

  const reload = useCallback(() => setTick((t) => t + 1), []);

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
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      setQ((current) => {
        if (current !== next) setPage(0);
        return next;
      });
    }, 320);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchList('products', {
      pagination: { page: page + 1, perPage },
      sort,
      filter: { q, category, active, stock },
    })
      .then(({ data, total: count }) => {
        if (!alive) return;
        setRows(data);
        setTotal(count);
      })
      .catch((e) => {
        if (alive) setError(e.message || 'Could not load products.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [page, perPage, sort, q, category, active, stock, tick]);

  useEffect(() => {
    let alive = true;
    fetchList('products', { pagination: { page: 1, perPage: 500 }, sort: { field: 'category', order: 'ASC' }, filter: {} })
      .then(({ data }) => {
        if (!alive) return;
        const unique = Array.from(new Set(data.map((p) => p.category).filter(Boolean))).sort((a, b) => a.localeCompare(b));
        setCategories(unique);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tick]);

  const hasFilters = Boolean(q || category || active || stock || searchInput);
  const filter = useMemo(() => ({ q, category, active, stock }), [q, category, active, stock]);

  function clearFilters() {
    setSearchInput('');
    setQ('');
    setCategory('');
    setActive('');
    setStock('');
    setPage(0);
    if (searchParams.toString()) setSearchParams({}, { replace: true });
  }

  function updateFilter(setter, value) {
    setter(value);
    setPage(0);
  }

  function handleSort(field) {
    setPage(0);
    setSort((current) =>
      current.field === field
        ? { field, order: current.order === 'ASC' ? 'DESC' : 'ASC' }
        : { field, order: field === 'name' || field === 'category' ? 'ASC' : 'DESC' }
    );
  }

  function sortCell(label, field, align = 'left') {
    const activeSort = sort.field === field;
    return (
      <TableCell align={align} sortDirection={activeSort ? sort.order.toLowerCase() : false}>
        <TableSortLabel
          active={activeSort}
          direction={activeSort ? sort.order.toLowerCase() : 'asc'}
          onClick={() => handleSort(field)}
          sx={{
            color: colors.muted,
            fontSize: '0.68rem',
            fontWeight: 700,
            letterSpacing: '0.14em',
            '&:hover': { color: colors.cream },
            '&.Mui-active': { color: colors.gold },
            '&.Mui-active .MuiTableSortLabel-icon': { color: colors.gold },
          }}
        >
          {label}
        </TableSortLabel>
      </TableCell>
    );
  }

  async function handleToggleActive(product) {
    if (busyId) return;
    const next = !product.active;
    setBusyId(product.id);
    try {
      const updated = await request(`/api/admin/products/${product.id}`, {
        method: 'PUT',
        body: toggleActivePayload(product, next),
      });
      setRows((current) => current.map((row) => (row.id === product.id ? { ...row, ...updated } : row)));
      setToast({
        severity: 'success',
        message: next ? `${product.name} is now live in the shop.` : `${product.name} is hidden from the shop.`,
      });
    } catch (e) {
      setToast({ severity: 'error', message: e.message || 'Could not update the product.' });
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const result = await deleteProduct(deleteTarget.id);
      setToast({
        severity: 'success',
        message: result?.archived
          ? `${deleteTarget.name} was archived. It is hidden from the shop; existing orders keep their history.`
          : `${deleteTarget.name} was deleted.`,
      });
      setDeleteTarget(null);
      if (rows.length === 1 && page > 0) setPage((p) => p - 1);
      else reload();
    } catch (e) {
      setToast({ severity: 'error', message: e.message || 'Could not delete the product.' });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const deleteArchives = (deleteTarget?.orderCount || 0) > 0;

  return (
    <Box sx={{ p: { xs: 2, sm: 3, lg: 4 }, maxWidth: 1440, mx: 'auto' }}>
      <Title title="Products" />
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        subtitle="Albums, shirts, caps, mugs and more. Add products, change prices and photos, and manage stock for every size or option."
        actions={
          <>
            <Button
              component="a"
              href={exportUrl('products', { filter, sort })}
              variant="outlined"
              color="secondary"
              startIcon={<DownloadRoundedIcon />}
            >
              Export CSV
            </Button>
            <Button component={Link} to="/products/create" variant="contained" startIcon={<AddRoundedIcon />}>
              Add product
            </Button>
          </>
        }
      />

      <Panel sx={{ mb: 2.5, p: { xs: 1.8, sm: 2.2 } }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: '1.6fr 1fr 1fr 1fr auto' }, gap: 1.5, alignItems: 'center' }}>
          <TextField
            placeholder="Search by name, slug or SKU…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search products"
            fullWidth
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ fontSize: 19, color: colors.muted }} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            select
            label="Category"
            value={category}
            onChange={(e) => updateFilter(setCategory, e.target.value)}
            fullWidth
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          >
            <MenuItem value="">All categories</MenuItem>
            {categories.map((c) => (
              <MenuItem key={c} value={c}>
                {c}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Status"
            value={active}
            onChange={(e) => updateFilter(setActive, e.target.value)}
            fullWidth
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          >
            <MenuItem value="">All statuses</MenuItem>
            <MenuItem value="true">Live in shop</MenuItem>
            <MenuItem value="false">Hidden</MenuItem>
          </TextField>
          <TextField
            select
            label="Stock"
            value={stock}
            onChange={(e) => updateFilter(setStock, e.target.value)}
            fullWidth
            slotProps={{ inputLabel: { shrink: true }, select: { displayEmpty: true } }}
          >
            <MenuItem value="">Any stock</MenuItem>
            <MenuItem value="low">Low stock</MenuItem>
            <MenuItem value="out">Sold out</MenuItem>
          </TextField>
          <Button
            variant="outlined"
            color="secondary"
            onClick={clearFilters}
            disabled={!hasFilters}
            startIcon={<FilterAltOffRoundedIcon />}
            sx={{ whiteSpace: 'nowrap' }}
          >
            Clear
          </Button>
        </Box>
      </Panel>

      {error && rows.length === 0 ? <ErrorBlock message={error} onRetry={reload} /> : null}
      {error && rows.length > 0 ? <ErrorBlock message={error} onRetry={reload} /> : null}

      <Box className="ns-table-wrap" sx={{ position: 'relative' }}>
        <LinearProgress sx={{ height: 2, visibility: loading ? 'visible' : 'hidden', backgroundColor: 'transparent', '& .MuiLinearProgress-bar': { backgroundColor: colors.gold } }} />
        {loading && rows.length === 0 ? (
          <LoadingBlock label="Loading products…" minHeight={320} />
        ) : !loading && rows.length === 0 ? (
          <Box sx={{ p: 3 }}>
            <EmptyBlock
              icon={<Inventory2RoundedIcon />}
              title={hasFilters ? 'No products match these filters' : 'No products yet'}
              message={hasFilters ? 'Try a different search or clear the filters.' : 'Add your first product to open the shop.'}
              action={
                hasFilters ? (
                  <Button variant="outlined" color="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : (
                  <Button component={Link} to="/products/create" variant="contained" startIcon={<AddRoundedIcon />}>
                    Add product
                  </Button>
                )
              }
            />
          </Box>
        ) : (
          <>
            <Box className="ns-scroll">
              <Table sx={{ minWidth: 980 }}>
                <TableHead>
                  <TableRow>
                    {sortCell('Product', 'name')}
                    {sortCell('Category', 'category')}
                    {sortCell('Price', 'priceOre', 'right')}
                    {sortCell('Stock', 'totalStock')}
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody sx={{ opacity: loading ? 0.55 : 1, transition: 'opacity 0.15s ease' }}>
                  {rows.map((p) => {
                    const onSale = p.compareAtPriceOre && p.compareAtPriceOre > p.priceOre;
                    const variantCount = (p.variants || []).filter((v) => v.active !== false).length;
                    return (
                      <TableRow key={p.id} hover>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, minWidth: 240 }}>
                            <Box
                              sx={{
                                width: 54,
                                height: 54,
                                borderRadius: '9px',
                                border: `1px solid ${colors.line}`,
                                backgroundColor: '#0f0e0c',
                                overflow: 'hidden',
                                flexShrink: 0,
                                display: 'grid',
                                placeItems: 'center',
                                color: colors.faint,
                              }}
                            >
                              {p.imageUrl ? (
                                <Box component="img" src={p.imageUrl} alt="" loading="lazy" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              ) : (
                                <ImageRoundedIcon sx={{ fontSize: 22 }} />
                              )}
                            </Box>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography
                                component={Link}
                                to={`/products/${p.id}`}
                                sx={{ display: 'block', color: colors.cream, fontWeight: 700, fontSize: '0.92rem', textDecoration: 'none', '&:hover': { color: colors.gold } }}
                              >
                                {p.name}
                              </Typography>
                              <Typography sx={{ color: colors.faint, fontSize: '0.74rem', mt: 0.2 }}>
                                /{p.slug}
                              </Typography>
                              {p.badge ? (
                                <Box sx={{ mt: 0.5 }}>
                                  <Pill label={p.badge} tone="gold" />
                                </Box>
                              ) : null}
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell sx={{ color: colors.muted, fontSize: '0.86rem', whiteSpace: 'nowrap' }}>{p.category || '—'}</TableCell>
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          <Typography component="span" sx={{ fontWeight: 700, fontSize: '0.9rem', color: onSale ? '#ff8b80' : colors.cream }}>
                            {formatMoney(p.priceOre)}
                          </Typography>
                          {onSale ? (
                            <Typography component="div" sx={{ color: colors.faint, fontSize: '0.76rem', textDecoration: 'line-through' }}>
                              {formatMoney(p.compareAtPriceOre)}
                            </Typography>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                            {p.totalStock <= 0 ? (
                              <Pill label="Sold out" tone="red" />
                            ) : (
                              <Typography component="span" sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
                                {formatNumber(p.totalStock)}
                              </Typography>
                            )}
                            <Typography component="span" sx={{ color: colors.faint, fontSize: '0.74rem' }}>
                              {variantCount > 1 || (p.variants || []).some((v) => v.label) ? `${variantCount} options` : '1 version'}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                            <Tooltip title={p.active ? 'Live in shop. Switch off to hide.' : 'Hidden from shop. Switch on to show.'}>
                              <span>
                                <Switch
                                  size="small"
                                  checked={Boolean(p.active)}
                                  onChange={() => handleToggleActive(p)}
                                  disabled={busyId === p.id}
                                  color="success"
                                  inputProps={{ 'aria-label': `${p.active ? 'Hide' : 'Show'} ${p.name}` }}
                                />
                              </span>
                            </Tooltip>
                            <Typography sx={{ fontSize: '0.74rem', color: p.active ? '#6fe0a0' : colors.faint, minWidth: 42 }}>
                              {p.active ? 'Live' : 'Hidden'}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                          <Tooltip title="Edit product">
                            <IconButton size="small" onClick={() => navigate(`/products/${p.id}`)} aria-label={`Edit ${p.name}`} sx={{ color: colors.muted, '&:hover': { color: colors.gold } }}>
                              <EditRoundedIcon sx={{ fontSize: 19 }} />
                            </IconButton>
                          </Tooltip>
                          {p.active ? (
                            <Tooltip title="View in shop">
                              <IconButton
                                size="small"
                                component="a"
                                href={`/product?slug=${encodeURIComponent(p.slug)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`View ${p.name} in shop`}
                                sx={{ color: colors.muted, '&:hover': { color: colors.gold } }}
                              >
                                <OpenInNewRoundedIcon sx={{ fontSize: 18 }} />
                              </IconButton>
                            </Tooltip>
                          ) : null}
                          <Tooltip title="Delete or archive">
                            <IconButton size="small" onClick={() => setDeleteTarget(p)} aria-label={`Delete ${p.name}`} sx={{ color: colors.muted, '&:hover': { color: '#ff8b80' } }}>
                              <DeleteOutlineRoundedIcon sx={{ fontSize: 19 }} />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Box>
            <TablePagination
              component="div"
              count={total}
              page={Math.min(page, Math.max(0, Math.ceil(total / perPage) - 1))}
              rowsPerPage={perPage}
              onPageChange={(_, nextPage) => setPage(nextPage)}
              onRowsPerPageChange={(e) => {
                setPerPage(parseInt(e.target.value, 10));
                setPage(0);
              }}
              rowsPerPageOptions={[12, 24, 48]}
              labelRowsPerPage="Rows"
              labelDisplayedRows={({ from, to, count }) => `${from}–${to} of ${count}`}
              sx={{ color: colors.muted, borderTop: `1px solid ${colors.line}`, '& .MuiTablePagination-selectIcon': { color: colors.muted } }}
            />
          </>
        )}
      </Box>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteArchives ? 'Archive product?' : 'Delete product?'}
        message={
          deleteTarget
            ? deleteArchives
              ? `${deleteTarget.name} appears in ${deleteTarget.orderCount} order${deleteTarget.orderCount === 1 ? '' : 's'}, so it cannot be removed for good. It will be hidden from the shop (archived) and its order history stays intact. You can show it again later.`
              : `${deleteTarget.name} has no orders. It will be permanently deleted with its sizes and stock. This cannot be undone.`
            : ''
        }
        confirmLabel={deleteArchives ? 'Archive product' : 'Delete for good'}
        confirmColor={deleteArchives ? 'primary' : 'error'}
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </Box>
  );
}
