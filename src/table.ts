export interface ColumnDef<TRow> {
  key: keyof TRow;
  label: string;
  /**
   * Render cell content. Return a string for plain text, or a DOM Node for
   * rich content (icons, buttons, checkboxes, etc.).
   * Also used as the search text (via .textContent for Nodes).
   */
  render?: (value: TRow[keyof TRow], row: TRow) => string | Node;
  /**
   * Produce the value used for sorting. Return a string for lexicographic
   * comparison (e.g. ISO date "2011-04-25"), or a number for numeric
   * comparison. When absent, the raw value is used and its type determines
   * the comparison method.
   */
  sortValue?: (value: TRow[keyof TRow]) => string | number;
  /** Enable sorting on this column. Defaults to true. */
  sortable?: boolean;
}

export interface TableGrouperOptions<TRow> {
  data: TRow[];
  columns: ColumnDef<TRow>[];
  groupBy: (keyof TRow)[];
  rowId?: (row: TRow, index: number) => string;
}

interface GroupNode<TRow> {
  value: string;
  /** Null-char-separated path from root, used as a unique key in the collapsed Set */
  path: string;
  level: number;
  children: GroupNode<TRow>[];
  rows: TRow[];
}

type SortDir = "asc" | "desc";

export class TableGrouper<TRow extends Record<string, unknown>> {
  #table: HTMLTableElement;
  #data: TRow[];
  #columns: ColumnDef<TRow>[];
  #groupBy: (keyof TRow)[];
  #rowId?: (row: TRow, index: number) => string;
  #rowIndexByRef = new WeakMap<TRow, number>();
  #collapsed = new Set<string>();
  #selectedRows = new Set<string>();
  #showSelectedOnly = false;
  #filterQuery = "";
  #sortKey: keyof TRow | null = null;
  #sortDir: SortDir = "asc";
  #pageSize = 5;
  #currentPage = 0;
  #nextElementId = 0;

  constructor(table: HTMLTableElement, options: TableGrouperOptions<TRow>) {
    this.#table = table;
    this.#data = options.data;
    this.#columns = options.columns;
    this.#groupBy = [...options.groupBy];
    this.#rowId = options.rowId;
    this.#data.forEach((row, index) => this.#rowIndexByRef.set(row, index));
    this.#render();
  }

  search(query: string): void {
    this.#filterQuery = query.trim().toLowerCase();
    this.#currentPage = 0;
    this.#renderBody();
  }

  collapseAll(): void {
    const tree = this.#buildTree(
      this.#filteredSortedData(),
      this.#groupBy,
      0,
      "",
    );
    for (const path of this.#allGroupPaths(tree)) {
      this.#collapsed.add(path);
    }
    this.#renderBody();
  }

  expandAll(): void {
    this.#collapsed.clear();
    this.#renderBody();
  }

  setGroupBy(keys: (keyof TRow)[]): void {
    this.#collapsed.clear();
    this.#groupBy = [...keys];
    this.#currentPage = 0;
    this.#render();
  }

  selectAllVisible(): void {
    for (const row of this.#filteredSortedData()) {
      this.#selectedRows.add(this.#rowKey(row));
    }
    this.#renderBody();
  }

  deselectAllVisible(): void {
    for (const row of this.#filteredSortedData()) {
      this.#selectedRows.delete(this.#rowKey(row));
    }
    this.#renderBody();
  }

  setShowSelectedOnly(enabled: boolean): void {
    this.#showSelectedOnly = enabled;
    this.#currentPage = 0;
    this.#renderBody();
  }

  setPage(page: number): void {
    this.#currentPage = Number.isFinite(page) ? Math.floor(page) : 0;
    this.#clampCurrentPage();
    this.#renderBody();
  }

  nextPage(): void {
    this.setPage(this.#currentPage + 1);
  }

  previousPage(): void {
    this.setPage(this.#currentPage - 1);
  }

  getCurrentPage(): number {
    return this.#currentPage;
  }

  getPageCount(): number {
    return this.#getPageCountForRows(this.#filteredSortedData().length);
  }

  getPageSize(): number {
    return this.#pageSize;
  }

  setPageSize(size: number): void {
    const nextSize = Number.isFinite(size) ? Math.floor(size) : 1;
    this.#pageSize = Math.max(1, nextSize);
    this.#currentPage = 0;
    this.#renderBody();
  }

  getSelectedCount(): number {
    return this.#selectedRows.size;
  }

  #buildTree(
    data: TRow[],
    groupKeys: (keyof TRow)[],
    level: number,
    parentPath: string,
  ): GroupNode<TRow>[] {
    if (groupKeys.length === 0) return [];

    const key = groupKeys[0]!;
    const rest = groupKeys.slice(1);
    const grouped = new Map<string, TRow[]>();

    for (const row of data) {
      const value = String(row[key] ?? "");
      let bucket = grouped.get(value);
      if (!bucket) {
        bucket = [];
        grouped.set(value, bucket);
      }
      bucket.push(row);
    }

    return [...grouped.entries()].map(([value, rows]) => {
      const path = parentPath ? `${parentPath}\0${value}` : value;
      return {
        value,
        path,
        level,
        children:
          rest.length > 0 ? this.#buildTree(rows, rest, level + 1, path) : [],
        rows: rest.length === 0 ? rows : [],
      };
    });
  }

  #allGroupPaths(nodes: GroupNode<TRow>[]): string[] {
    const paths: string[] = [];
    for (const node of nodes) {
      paths.push(node.path);
      paths.push(...this.#allGroupPaths(node.children));
    }
    return paths;
  }

  #visibleColumns(): ColumnDef<TRow>[] {
    return this.#columns.filter((c) => !this.#groupBy.includes(c.key));
  }

  #rowKey(row: TRow): string {
    const index = this.#rowIndexByRef.get(row) ?? -1;
    return this.#rowId ? this.#rowId(row, index) : String(index);
  }

  #isRowSelected(row: TRow): boolean {
    return this.#selectedRows.has(this.#rowKey(row));
  }

  #collectRowsFromGroup(node: GroupNode<TRow>): TRow[] {
    if (node.children.length === 0) return node.rows;
    return node.children.flatMap((child) => this.#collectRowsFromGroup(child));
  }

  #newElementId(prefix: string): string {
    this.#nextElementId += 1;
    return `${prefix}-${this.#nextElementId}`;
  }

  #getPageCountForRows(totalRows: number): number {
    return Math.max(1, Math.ceil(totalRows / this.#pageSize));
  }

  #clampCurrentPage(totalRows?: number): void {
    const rowCount = totalRows ?? this.#filteredSortedData().length;
    const lastPage = this.#getPageCountForRows(rowCount) - 1;
    this.#currentPage = Math.max(0, Math.min(this.#currentPage, lastPage));
  }

  #getPageWindow(totalRows: number): { start: number; end: number } {
    this.#clampCurrentPage(totalRows);
    const start = this.#currentPage * this.#pageSize;
    return { start, end: start + this.#pageSize };
  }

  #emitRenderState(totalRows: number): void {
    this.#table.dispatchEvent(
      new CustomEvent("tablegrouper:render", {
        detail: {
          currentPage: this.#currentPage,
          pageCount: this.#getPageCountForRows(totalRows),
          pageSize: this.#pageSize,
          totalRows,
        },
      }),
    );
  }

  /** Extract a plain-text representation of a cell for search matching. */
  #cellText(col: ColumnDef<TRow>, row: TRow): string {
    const value = row[col.key];
    if (!col.render) return String(value ?? "");
    const rendered = col.render(value, row);
    return typeof rendered === "string"
      ? rendered
      : (rendered.textContent ?? "");
  }

  #filteredData(): TRow[] {
    const searched = !this.#filterQuery
      ? this.#data
      : this.#data.filter((row) =>
          this.#columns.some((col) =>
            this.#cellText(col, row).toLowerCase().includes(this.#filterQuery),
          ),
        );

    if (!this.#showSelectedOnly) return searched;
    return searched.filter((row) => this.#isRowSelected(row));
  }

  #filteredSortedData(): TRow[] {
    const data = this.#filteredData();
    if (!this.#sortKey) return data;

    const key = this.#sortKey;
    const dir = this.#sortDir;
    const col = this.#columns.find((c) => c.key === key)!;

    // Precompute sort keys once — O(n) — to avoid repeated calls during sort
    const sortKeys = new Map<TRow, string | number>(
      data.map((row) => {
        const raw = row[key];
        return [
          row,
          col.sortValue ? col.sortValue(raw) : (raw as string | number),
        ];
      }),
    );

    return [...data].sort((a, b) => {
      const av = sortKeys.get(a)!;
      const bv = sortKeys.get(b)!;
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av ?? "").localeCompare(String(bv ?? ""));
      return dir === "asc" ? cmp : -cmp;
    });
  }

  #render(): void {
    this.#renderHead();
    this.#renderBody();
  }

  #renderHead(): void {
    const thead = this.#table.tHead ?? this.#table.createTHead();
    thead.innerHTML = "";
    const tr = thead.insertRow();

    const selectTh = document.createElement("th");
    selectTh.classList.add("selection-col");
    selectTh.textContent = "Select";
    tr.appendChild(selectTh);

    for (const col of this.#visibleColumns()) {
      const th = document.createElement("th");
      const isSortable = col.sortable !== false;

      th.textContent = col.label;

      if (isSortable) {
        th.classList.add("sortable");
        const isActive = this.#sortKey === col.key;
        if (isActive) th.classList.add("sort-active");
        const indicator = document.createElement("span");
        indicator.classList.add("sort-indicator");
        indicator.textContent = isActive
          ? this.#sortDir === "asc"
            ? " ▲"
            : " ▼"
          : " ⇅";
        th.appendChild(indicator);
        th.addEventListener("click", () => this.#onHeaderClick(col.key));
      }

      tr.appendChild(th);
    }
  }

  #onHeaderClick(key: keyof TRow): void {
    if (this.#sortKey === key) {
      if (this.#sortDir === "asc") {
        this.#sortDir = "desc";
      } else {
        this.#sortKey = null;
        this.#sortDir = "asc";
      }
    } else {
      this.#sortKey = key;
      this.#sortDir = "asc";
    }
    this.#currentPage = 0;
    this.#render();
  }

  #renderBody(): void {
    const tbody = this.#table.tBodies.item(0) ?? this.#table.createTBody();
    const fragment = document.createDocumentFragment();
    const data = this.#filteredSortedData();
    const { start, end } = this.#getPageWindow(data.length);
    const pageRows = data.slice(start, end);

    if (this.#groupBy.length === 0) {
      for (const row of pageRows) {
        fragment.appendChild(this.#createDataRow(row, true, 0));
      }
    } else {
      const tree = this.#buildTree(data, this.#groupBy, 0, "");
      const pageRowSet = new Set<TRow>(pageRows);
      this.#appendGroupNodes(tree, fragment, true, pageRowSet);
    }

    tbody.replaceChildren(fragment);
    this.#emitRenderState(data.length);
  }

  #appendGroupNodes(
    nodes: GroupNode<TRow>[],
    container: DocumentFragment | HTMLTableSectionElement,
    parentVisible: boolean,
    pageRowSet: Set<TRow>,
  ): void {
    for (const node of nodes) {
      const hasPageRows = this.#groupHasPageRows(node, pageRowSet);
      if (!hasPageRows) continue;

      const isCollapsed = this.#collapsed.has(node.path);
      container.appendChild(
        this.#createGroupRow(node, isCollapsed, parentVisible),
      );

      const childrenVisible = parentVisible && !isCollapsed;
      if (node.children.length > 0) {
        this.#appendGroupNodes(
          node.children,
          container,
          childrenVisible,
          pageRowSet,
        );
      } else {
        for (const row of node.rows) {
          if (!pageRowSet.has(row)) continue;
          container.appendChild(
            this.#createDataRow(row, childrenVisible, node.level + 1),
          );
        }
      }
    }
  }

  #groupHasPageRows(node: GroupNode<TRow>, pageRowSet: Set<TRow>): boolean {
    if (node.children.length === 0) {
      return node.rows.some((row) => pageRowSet.has(row));
    }
    return node.children.some((child) => this.#groupHasPageRows(child, pageRowSet));
  }

  #createGroupRow(
    node: GroupNode<TRow>,
    isCollapsed: boolean,
    visible: boolean,
  ): HTMLTableRowElement {
    const colCount = Math.max(1, this.#visibleColumns().length + 1);
    const tr = document.createElement("tr");
    tr.classList.add("group-row");
    tr.setAttribute("data-group-level", String(node.level));
    tr.style.setProperty("--group-level", String(node.level));
    if (!visible) tr.style.display = "none";

    const td = document.createElement("td");
    td.colSpan = colCount;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !isCollapsed;
    checkbox.classList.add("group-toggle");
    checkbox.id = this.#newElementId("group-toggle");

    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        this.#collapsed.delete(node.path);
      } else {
        this.#collapsed.add(node.path);
      }
      this.#renderBody();
    });

    const groupRows = this.#collectRowsFromGroup(node);
    const selectedCount = groupRows.reduce(
      (count, row) => count + (this.#isRowSelected(row) ? 1 : 0),
      0,
    );

    const selectGroup = document.createElement("input");
    selectGroup.type = "checkbox";
    selectGroup.classList.add("group-select");
    selectGroup.checked =
      selectedCount > 0 && selectedCount === groupRows.length;
    selectGroup.indeterminate =
      selectedCount > 0 && selectedCount < groupRows.length;

    selectGroup.addEventListener("change", () => {
      for (const row of groupRows) {
        const key = this.#rowKey(row);
        if (selectGroup.checked) {
          this.#selectedRows.add(key);
        } else {
          this.#selectedRows.delete(key);
        }
      }
      this.#renderBody();
    });

    const label = document.createElement("label");
    label.textContent = ` ${node.value}`;
    label.htmlFor = checkbox.id;

    td.appendChild(checkbox);
    td.appendChild(label);
    td.appendChild(selectGroup);
    tr.appendChild(td);
    return tr;
  }

  #createDataRow(
    row: TRow,
    visible: boolean,
    level: number,
  ): HTMLTableRowElement {
    const tr = document.createElement("tr");
    tr.classList.add("data-row");
    tr.setAttribute("data-group-level", String(level));
    tr.style.setProperty("--group-level", String(level));
    if (!visible) tr.style.display = "none";

    const selected = this.#isRowSelected(row);
    if (selected) tr.classList.add("row-selected");

    const selectTd = document.createElement("td");
    selectTd.classList.add("selection-col");
    const selectRow = document.createElement("input");
    selectRow.type = "checkbox";
    selectRow.classList.add("row-select");
    selectRow.checked = selected;
    selectRow.addEventListener("change", () => {
      const key = this.#rowKey(row);
      if (selectRow.checked) {
        this.#selectedRows.add(key);
      } else {
        this.#selectedRows.delete(key);
      }
      this.#renderBody();
    });
    selectTd.appendChild(selectRow);
    tr.appendChild(selectTd);

    for (const col of this.#visibleColumns()) {
      const td = document.createElement("td");
      const value = row[col.key];
      const rendered = col.render
        ? col.render(value, row)
        : String(value ?? "");
      if (typeof rendered === "string") {
        td.textContent = rendered;
      } else {
        td.appendChild(rendered);
      }
      tr.appendChild(td);
    }
    return tr;
  }
}
