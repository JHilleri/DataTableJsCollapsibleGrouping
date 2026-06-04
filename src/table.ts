export interface ColumnDef<TRow> {
  key: keyof TRow;
  label: string;
  format?: (value: TRow[keyof TRow]) => string;
  /** Enable sorting on this column. Defaults to true. */
  sortable?: boolean;
  /** How to compare values. Defaults to 'string'. */
  sortType?: "string" | "number";
}

export interface TableGrouperOptions<TRow> {
  data: TRow[];
  columns: ColumnDef<TRow>[];
  groupBy: (keyof TRow)[];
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
  #collapsed = new Set<string>();
  #filterQuery = "";
  #sortKey: keyof TRow | null = null;
  #sortDir: SortDir = "asc";

  constructor(table: HTMLTableElement, options: TableGrouperOptions<TRow>) {
    this.#table = table;
    this.#data = options.data;
    this.#columns = options.columns;
    this.#groupBy = [...options.groupBy];
    this.#render();
  }

  search(query: string): void {
    this.#filterQuery = query.trim().toLowerCase();
    this.#renderBody();
  }

  collapseAll(): void {
    const tree = this.#buildTree(this.#filteredSortedData(), this.#groupBy, 0, "");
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
    this.#render();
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
        children: rest.length > 0 ? this.#buildTree(rows, rest, level + 1, path) : [],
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

  #render(): void {
    this.#renderHead();
    this.#renderBody();
  }

  #renderHead(): void {
    const thead = this.#table.tHead ?? this.#table.createTHead();
    thead.innerHTML = "";
    const tr = thead.insertRow();
    for (const col of this.#visibleColumns()) {
      const th = document.createElement("th");
      const isSortable = col.sortable !== false;

      if (isSortable) {
        th.classList.add("sortable");
        const isActive = this.#sortKey === col.key;
        th.textContent = col.label;
        const indicator = document.createElement("span");
        indicator.classList.add("sort-indicator");
        indicator.textContent = isActive ? (this.#sortDir === "asc" ? " ▲" : " ▼") : " ⇅";
        if (isActive) th.classList.add("sort-active");
        th.appendChild(indicator);
        th.addEventListener("click", () => this.#onHeaderClick(col.key));
      } else {
        th.textContent = col.label;
      }

      tr.appendChild(th);
    }
  }

  #onHeaderClick(key: keyof TRow): void {
    if (this.#sortKey === key) {
      if (this.#sortDir === "asc") {
        this.#sortDir = "desc";
      } else {
        // third click clears sort
        this.#sortKey = null;
        this.#sortDir = "asc";
      }
    } else {
      this.#sortKey = key;
      this.#sortDir = "asc";
    }
    this.#render();
  }

  #filteredData(): TRow[] {
    if (!this.#filterQuery) return this.#data;
    return this.#data.filter((row) =>
      this.#columns.some((col) => {
        const value = col.format
          ? col.format(row[col.key])
          : String(row[col.key] ?? "");
        return value.toLowerCase().includes(this.#filterQuery);
      }),
    );
  }

  #filteredSortedData(): TRow[] {
    const data = this.#filteredData();
    if (!this.#sortKey) return data;

    const key = this.#sortKey;
    const dir = this.#sortDir;
    const col = this.#columns.find((c) => c.key === key);
    const isNumeric = col?.sortType === "number";

    return [...data].sort((a, b) => {
      const av = a[key] ?? "";
      const bv = b[key] ?? "";
      let cmp: number;
      if (isNumeric) {
        cmp = (Number(av) || 0) - (Number(bv) || 0);
      } else {
        cmp = String(av).localeCompare(String(bv));
      }
      return dir === "asc" ? cmp : -cmp;
    });
  }

  #renderBody(): void {
    const tbody = this.#table.tBodies.item(0) ?? this.#table.createTBody();
    const fragment = document.createDocumentFragment();
    const data = this.#filteredSortedData();

    if (this.#groupBy.length === 0) {
      for (const row of data) {
        fragment.appendChild(this.#createDataRow(row, true, 0));
      }
    } else {
      const tree = this.#buildTree(data, this.#groupBy, 0, "");
      this.#appendGroupNodes(tree, fragment, true);
    }

    tbody.replaceChildren(fragment);
  }

  #appendGroupNodes(
    nodes: GroupNode<TRow>[],
    container: DocumentFragment | HTMLTableSectionElement,
    parentVisible: boolean,
  ): void {
    for (const node of nodes) {
      const isCollapsed = this.#collapsed.has(node.path);
      container.appendChild(this.#createGroupRow(node, isCollapsed, parentVisible));

      const childrenVisible = parentVisible && !isCollapsed;
      if (node.children.length > 0) {
        this.#appendGroupNodes(node.children, container, childrenVisible);
      } else {
        for (const row of node.rows) {
          container.appendChild(this.#createDataRow(row, childrenVisible, node.level + 1));
        }
      }
    }
  }

  #createGroupRow(
    node: GroupNode<TRow>,
    isCollapsed: boolean,
    visible: boolean,
  ): HTMLTableRowElement {
    const colCount = Math.max(1, this.#visibleColumns().length);
    const tr = document.createElement("tr");
    tr.setAttribute("data-group-level", String(node.level));
    tr.style.setProperty("--group-level", String(node.level));
    if (!visible) tr.style.display = "none";

    const td = document.createElement("td");
    td.colSpan = colCount;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !isCollapsed;
    checkbox.classList.add("group-toggle");

    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        this.#collapsed.delete(node.path);
      } else {
        this.#collapsed.add(node.path);
      }
      this.#renderBody();
    });

    const label = document.createElement("label");
    label.textContent = ` ${node.value}`;

    td.appendChild(checkbox);
    td.appendChild(label);
    tr.appendChild(td);
    return tr;
  }

  #createDataRow(row: TRow, visible: boolean, level: number): HTMLTableRowElement {
    const tr = document.createElement("tr");
    tr.setAttribute("data-group-level", String(level));
    tr.style.setProperty("--group-level", String(level));
    if (!visible) tr.style.display = "none";

    for (const col of this.#visibleColumns()) {
      const td = document.createElement("td");
      const value = row[col.key];
      td.textContent = col.format ? col.format(value) : String(value ?? "");
      tr.appendChild(td);
    }
    return tr;
  }
}
