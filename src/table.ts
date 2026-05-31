import type { Api, ApiRowsMethods, Config } from "datatables.net-dt";
import DataTable from "datatables.net-rowgroup-dt";

class RowGroupData {
  parent?: RowGroupData;
  row: HTMLTableRowElement;
  #children: Set<RowGroupData>;
  #input: HTMLInputElement | undefined;

  constructor(row: HTMLTableRowElement, parent?: RowGroupData) {
    this.row = row;
    this.parent = parent;
    this.#children = new Set<RowGroupData>();

    if (parent) {
      parent.#children.add(this);
    }

    this.#input = row.querySelector("input[type=checkbox]") ?? undefined;
  }

  get parents() {
    return (function* (current: RowGroupData): Iterable<RowGroupData> {
      while (current.parent) {
        current = current.parent;
        yield current;
      }
    })(this);
  }

  get collapsed() {
    return this.#input?.checked === false;
  }

  set collapsed(value: boolean) {
    if (this.#input) {
      this.#input.checked = !value;
    }
  }

  get visible() {
    return ![...this.parents].some((p) => p.collapsed);
  }

  update() {
    if (this.visible) {
      this.row.style.display = "";
    } else {
      this.row.style.display = "none";
    }
    for (const child of this.#children) {
      child.update();
    }
  }

  setParent(parent: RowGroupData | undefined) {
    if (this.parent) {
      this.parent.#children.delete(this);
    }
    this.parent = parent;
    if (parent) {
      parent.#children.add(this);
    }
  }
}

export class DataTableWithRowGroup {
  table: HTMLTableElement;
  api: Api<any>;
  #rowData = new WeakMap<HTMLTableRowElement, RowGroupData>();

  constructor(
    table: HTMLTableElement,
    options: Exclude<Config, "rowGroup">,
    rowGroup: (number | string)[],
  ) {
    const rowGroupOptions: Config["rowGroup"] = {
      dataSrc: rowGroup,
      startRender: (rowsAsRow, group, level) => {
        const rows = rowsAsRow as unknown as ApiRowsMethods<any>;
        const nodes = rows.nodes().toArray() as HTMLTableRowElement[];
        const children = nodes.map((n) => this.#getRowData(n));

        const randomId = Math.random().toString(36).slice(2);
        const displayInput = document.createElement("input");
        displayInput.type = "checkbox";
        displayInput.checked = true;
        displayInput.id = `group-toggle-${randomId}`;
        displayInput.setAttribute("data-collapse-toggle-for", group);
        displayInput.classList.add("group-toggle");

        const label = document.createElement("label");
        label.htmlFor = displayInput.id;
        label.textContent = `Group: ${group} (Level: ${level})`;

        const cell = document.createElement("td");
        cell.colSpan = table.querySelectorAll("thead th").length;
        cell.appendChild(displayInput);
        cell.appendChild(label);

        const row = document.createElement("tr");
        row.setAttribute("data-group", group);
        row.setAttribute("data-group-level", String(level));
        row.appendChild(cell);

        const rowData = this.#getRowData(row);

        if (children.length > 0) {
          rowData.setParent(children[0].parent);

          for (const child of children) {
            child.setParent(rowData);
            child.row.setAttribute("data-group-level", String(level + 1));
          }
        }

        displayInput.addEventListener("change", () => rowData.update());

        return row;
      },
    };
    this.api = new DataTable(table, {
      ...options,
      rowGroup: rowGroupOptions,
    });
    this.table = table;
  }

  #getRowData(row: HTMLTableRowElement): RowGroupData {
    const existingData = this.#rowData.get(row);
    if (!existingData) {
      const newData = new RowGroupData(row);
      this.#rowData.set(row, newData);
      return newData;
    }
    return existingData;
  }

  #setTableCollapseState(collapsed: boolean) {
    const rows = [
      ...this.table.querySelectorAll("tr"),
    ] as Array<HTMLTableRowElement>;

    for (const row of rows) {
      const rowData = this.#getRowData(row);
      rowData.collapsed = collapsed;
    }

    for (const row of this.table.querySelectorAll("tr[data-group-level='0']")) {
      const rowData = this.#getRowData(row as HTMLTableRowElement);
      rowData.update();
    }
  }

  public collapseAll() {
    this.#setTableCollapseState(true);
  }

  public expandAll() {
    this.#setTableCollapseState(false);
  }
}
