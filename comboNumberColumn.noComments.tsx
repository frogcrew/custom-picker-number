import * as React from 'react';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import InputBase from '@mui/material/InputBase';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import Paper from '@mui/material/Paper';
import Popper from '@mui/material/Popper';
import { createSvgIcon } from '@mui/material/utils';
import {
  GridCellModes,
  useGridApiContext,
  type GridApiPremium,
  type GridCellParams,
  type GridColDef,
  type GridRenderCellParams,
  type GridRenderEditCellParams,
  type GridRowId,
  type GridValidRowModel,
  type MuiEvent,
} from '@mui/x-data-grid-premium';

const ExpandMoreIcon = createSvgIcon(<path d="M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z" />, 'ExpandMore');
const ExpandLessIcon = createSvgIcon(<path d="m12 8-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z" />, 'ExpandLess');

export type ComboValue = number | string | null;

export type ComboIcon = React.ElementType<{ fontSize?: 'inherit' | 'small' | 'medium' | 'large' }>;

export interface ComboNumberIcons {
  view?: ComboIcon;
  editClosed?: ComboIcon;
  editOpen?: ComboIcon;
}

export interface ComboNumberConfig {
  options: readonly string[];
  allowDecimals?: boolean;
  cellPaddingX?: number;
  icons?: ComboNumberIcons;
}

type ComboColDef<R extends GridValidRowModel> = GridColDef<R, ComboValue> & {
  comboConfig: ComboNumberConfig;
};

const getConfig = (colDef: unknown): ComboNumberConfig | undefined =>
  (colDef as Partial<ComboColDef<GridValidRowModel>> | undefined)?.comboConfig;

const numberPattern = (config: ComboNumberConfig) =>
  config.allowDecimals ? /^\d*\.?\d*$/ : /^\d*$/;

const isOption = (config: ComboNumberConfig, text: unknown): text is string =>
  typeof text === 'string' && config.options.includes(text);

const isAllowedStartKey = (key: string, config: ComboNumberConfig) =>
  /^\d$/.test(key) || (!!config.allowDecimals && key === '.');

const isPrintableKey = (event: React.KeyboardEvent) =>
  event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;

export function parseComboValue(raw: unknown, config: ComboNumberConfig): ComboValue {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const text = String(raw).trim();
  if (text === '') return null;
  if (isOption(config, text)) return text;
  if (numberPattern(config).test(text) && text !== '.') return Number(text);
  return text;
}

export function isValidComboValue(value: unknown, config: ComboNumberConfig): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && (!!config.allowDecimals || Number.isInteger(value));
  }
  return isOption(config, value);
}

export function toBackendValue(value: ComboValue): string {
  return value === null ? '' : String(value);
}

const DEFAULT_CELL_PADDING_X = 16;
const EDITING_CELL_PADDING = 1;

const VIEW_ICON_COLOR = 'primary.main';
const EDIT_ICON_COLOR = 'action.active';

const caretButtonSx = {
  p: 0.25,
  flexShrink: 0,
  '&:hover': { backgroundColor: 'transparent' },
} as const;

const toInputString = (value: unknown): string =>
  value === null || value === undefined ? '' : String(value);

const pendingOpen = new WeakMap<object, Set<string>>();
const cellKey = (id: GridRowId, field: string) => `${String(id)}\u0000${field}`;

function markPendingOpen(api: object, id: GridRowId, field: string) {
  let set = pendingOpen.get(api);
  if (!set) {
    set = new Set();
    pendingOpen.set(api, set);
  }
  set.add(cellKey(id, field));
}
const hasPendingOpen = (api: object, id: GridRowId, field: string) =>
  !!pendingOpen.get(api)?.has(cellKey(id, field));
const clearPendingOpen = (api: object, id: GridRowId, field: string) =>
  pendingOpen.get(api)?.delete(cellKey(id, field));

type ApiLike = Pick<GridApiPremium, 'getCellMode' | 'startCellEditMode'>;

function startEditWithListOpen(api: ApiLike, id: GridRowId, field: string) {
  if (api.getCellMode(id, field) !== GridCellModes.View) return;
  markPendingOpen(api, id, field);
  api.startCellEditMode({ id, field });
}

export function handleComboCellKeyDown(
  apiRef: React.RefObject<GridApiPremium | null>,
  params: GridCellParams,
  event: React.KeyboardEvent,
): boolean {
  const config = getConfig(params.colDef);
  if (!config || params.cellMode !== GridCellModes.View || !params.isEditable) return false;
  const muiEvent = event as MuiEvent<React.KeyboardEvent>;

  if (event.altKey && event.key === 'ArrowDown') {
    event.preventDefault();
    muiEvent.defaultMuiPrevented = true;
    if (apiRef.current) startEditWithListOpen(apiRef.current, params.id, params.field);
    return true;
  }

  if (isPrintableKey(event) && !isAllowedStartKey(event.key, config)) {
    muiEvent.defaultMuiPrevented = true;
    return true;
  }
  return false;
}

export function useComboNumberGridHandlers(apiRef: React.RefObject<GridApiPremium | null>) {
  const onCellKeyDown = React.useCallback(
    (params: GridCellParams, event: MuiEvent<React.KeyboardEvent<HTMLElement>>) => {
      handleComboCellKeyDown(apiRef, params, event);
    },
    [apiRef],
  );
  return { onCellKeyDown };
}

function ComboViewCell(props: GridRenderCellParams<GridValidRowModel, ComboValue>) {
  const { id, field, value, formattedValue, isEditable, colDef } = props;
  const apiRef = useGridApiContext();
  const ViewIcon = getConfig(colDef)?.icons?.view ?? ExpandMoreIcon;

  const handleCaretClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    if (!isEditable) return;
    startEditWithListOpen(apiRef.current, id, field);
  };

  return (
    <Box
      data-testid="combo-view"
      sx={{ display: 'flex', alignItems: 'center', width: '100%', height: '100%', gap: 0.25 }}
    >
      <Box
        component="span"
        sx={{
          flex: 1,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          textAlign: 'left',
        }}
      >
        {(formattedValue as React.ReactNode) ?? toInputString(value)}
      </Box>
      <IconButton
        size="small"
        tabIndex={-1}
        aria-label="Open options"
        disabled={!isEditable}
        onClick={handleCaretClick}
        onDoubleClick={(event) => event.stopPropagation()}
        disableRipple
        sx={{ ...caretButtonSx, color: VIEW_ICON_COLOR }}
      >
        <ViewIcon fontSize="small" />
      </IconButton>
    </Box>
  );
}

function ComboEditCell(props: GridRenderEditCellParams<GridValidRowModel, ComboValue>) {
  const { id, field, value, hasFocus, colDef } = props;
  const config = getConfig(colDef)!;
  const { options } = config;
  const apiRef = useGridApiContext();
  const pattern = numberPattern(config);
  const editInset = (config.cellPaddingX ?? DEFAULT_CELL_PADDING_X) - EDITING_CELL_PADDING;
  const listId = React.useId();

  const inputRef = React.useRef<HTMLInputElement>(null);
  const [anchor, setAnchor] = React.useState<HTMLDivElement | null>(null);
  const [inputValue, setInputValue] = React.useState(() => toInputString(value));
  const [open, setOpen] = React.useState(() => hasPendingOpen(apiRef.current, id, field));
  const [highlighted, setHighlighted] = React.useState(() =>
    isOption(config, value) ? options.indexOf(value) : -1,
  );

  React.useEffect(() => {
    clearPendingOpen(apiRef.current, id, field);
  }, [apiRef, id, field]);

  React.useLayoutEffect(() => {
    const input = inputRef.current;
    if (hasFocus && input) {
      input.focus();
      if (isOption(config, input.value)) input.select();
    }
  }, [hasFocus]);

  const updateValue = (next: string) => {
    setInputValue(next);
    apiRef.current.setEditCellValue({ id, field, value: next });
  };

  const selectOption = async (option: string) => {
    setOpen(false);
    await apiRef.current.setEditCellValue({ id, field, value: option });
    apiRef.current.stopCellEditMode({ id, field });
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    const native = event.nativeEvent as Partial<InputEvent>;
    let candidate = next;

    if (isOption(config, inputValue) && next !== inputValue && !pattern.test(next)) {
      if (native.inputType?.startsWith('delete') || next.length < inputValue.length) {
        candidate = '';
      } else if (native.data && pattern.test(native.data)) {
        candidate = native.data;
      } else {
        return;
      }
    }

    if (!pattern.test(candidate) || candidate === inputValue) return;
    setHighlighted(-1);
    updateValue(candidate);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const { key, altKey } = event;
    const swallow = () => {
      event.preventDefault();
      event.stopPropagation();
    };

    if (!open) {
      if (key === 'ArrowDown') {
        swallow();
        setOpen(true);
        if (!altKey && highlighted < 0) setHighlighted(0);
      } else if (key === 'ArrowUp') {
        swallow();
      }
      return;
    }

    switch (key) {
      case 'ArrowDown':
        swallow();
        if (altKey) return;
        setHighlighted((h) => (h + 1) % options.length);
        break;
      case 'ArrowUp':
        swallow();
        if (altKey) {
          setOpen(false);
          return;
        }
        setHighlighted((h) => (h <= 0 ? options.length - 1 : h - 1));
        break;
      case 'Enter':
        if (highlighted >= 0) {
          swallow();
          selectOption(options[highlighted]);
        } else {
          setOpen(false);
        }
        break;
      default:
        break;
    }
  };

  const toggleOpen = (event: React.MouseEvent) => {
    event.stopPropagation();
    setOpen((o) => !o);
    inputRef.current?.focus();
  };

  const activeId = open && highlighted >= 0 ? `${listId}-opt-${highlighted}` : undefined;
  const CaretIcon = open
    ? (config.icons?.editOpen ?? ExpandLessIcon)
    : (config.icons?.editClosed ?? ExpandMoreIcon);

  return (
    <Box
      ref={setAnchor}
      data-testid="combo-edit"
      sx={{ display: 'flex', alignItems: 'center', width: '100%', height: '100%', gap: 0.25 }}
    >
      <InputBase
        fullWidth
        inputRef={inputRef}
        value={inputValue}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        inputProps={{
          role: 'combobox',
          inputMode: config.allowDecimals ? 'decimal' : 'numeric',
          'aria-autocomplete': 'none',
          'aria-expanded': open,
          'aria-controls': open ? listId : undefined,
          'aria-activedescendant': activeId,
        }}
        sx={{
          fontSize: 'inherit',
          height: '100%',
          '& input': { p: `0 0 0 ${editInset}px`, textAlign: 'left' },
        }}
      />
      <IconButton
        size="small"
        tabIndex={-1}
        aria-label={open ? 'Close options' : 'Open options'}
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggleOpen}
        onDoubleClick={(event) => event.stopPropagation()}
        disableRipple
        sx={{
          ...caretButtonSx,
          mr: `${editInset}px`,
          color: EDIT_ICON_COLOR,
        }}
      >
        <CaretIcon fontSize="small" />
      </IconButton>

      <Popper
        open={open && !!anchor}
        anchorEl={anchor}
        placement="bottom-start"
        sx={(theme) => ({ zIndex: theme.zIndex.modal })}
      >
        <Paper
          elevation={8}
          onMouseDown={(event) => event.preventDefault()}
          sx={{ minWidth: anchor?.offsetWidth, maxHeight: 280, overflowY: 'auto' }}
        >
          <List dense role="listbox" id={listId}>
            {options.map((option, index) => (
              <ListItemButton
                key={option}
                id={`${listId}-opt-${index}`}
                role="option"
                tabIndex={-1}
                selected={index === highlighted}
                aria-selected={index === highlighted}
                onMouseEnter={() => setHighlighted(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  selectOption(option);
                }}
              >
                {option}
              </ListItemButton>
            ))}
          </List>
        </Paper>
      </Popper>
    </Box>
  );
}

export function createComboNumberColumn<R extends GridValidRowModel = GridValidRowModel>(
  colDef: Omit<GridColDef<R, ComboValue>, 'type' | 'renderCell' | 'renderEditCell'>,
  config: ComboNumberConfig,
): GridColDef<R, ComboValue> {
  const column: ComboColDef<R> = {
    editable: true,
    sortable: false,
    filterable: false,
    aggregable: false,
    groupable: false,
    valueFormatter: (value: unknown) =>
      (typeof value === 'number' ? value.toLocaleString() : (value ?? '')) as never,
    valueGetter: (value) => parseComboValue(value, config),
    valueParser: (value) => parseComboValue(value, config),
    valueSetter: (value, row) => ({
      ...row,
      [colDef.field]: toBackendValue(parseComboValue(value, config)),
    }),
    preProcessEditCellProps: (params) => ({
      ...params.props,
      error: !isValidComboValue(parseComboValue(params.props.value, config), config),
    }),
    ...colDef,
    renderCell: (params) => <ComboViewCell {...(params as GridRenderCellParams)} />,
    renderEditCell: (params) => <ComboEditCell {...(params as GridRenderEditCellParams)} />,
    comboConfig: config,
  };
  return column;
}
