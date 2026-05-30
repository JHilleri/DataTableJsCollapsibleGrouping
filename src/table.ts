import type { ApiRowsMethods } from "datatables.net-dt";
import DataTable from "datatables.net-rowgroup-dt";

class GroupCollapseChangedEvent extends CustomEvent<{
  collapsed: boolean;
}> {
  static readonly eventName = "group-collapse-changed";

  constructor(collapsed: boolean) {
    super(GroupCollapseChangedEvent.eventName, {
      detail: { collapsed },
      bubbles: true,
      composed: true,
    });
  }
}

const table = document.getElementById("example") as HTMLTableElement;
const dataSrc = [1, 2];
const visibleColumnCount =
  table.querySelectorAll("thead th").length - dataSrc.length;

const collapseAllButton = document.getElementById("collapse-all") as HTMLButtonElement;
const expandAllButton = document.getElementById("expand-all") as HTMLButtonElement;

collapseAllButton.addEventListener("click", () => {
  setTableCollapseState(table, true);
});

expandAllButton.addEventListener("click", () => {
  setTableCollapseState(table, false);
});

new DataTable(table, {
  columnDefs: [{ visible: false, targets: dataSrc }],
  order: dataSrc.map((col) => [col, "asc"] as [number, string]),
  rowGroup: {
    dataSrc: dataSrc,
    startRender: (rowsAsRow, group, level) => {
      const rows = rowsAsRow as unknown as ApiRowsMethods<any>;
      const nodes = rows.nodes().toArray() as HTMLTableRowElement[];

      const displayInput = document.createElement("input");
      displayInput.type = "checkbox";
      displayInput.checked = true;
      displayInput.setAttribute("data-collapse-toggle-for", group);
      displayInput.addEventListener("change", (event) => {
        const target = event.target as HTMLInputElement;
        const collapsed = !target.checked;
        const row = target.closest("tr");
        row?.dispatchEvent(new GroupCollapseChangedEvent(collapsed));

        event.stopPropagation();
      });

      const cell = document.createElement("td");
      cell.colSpan = visibleColumnCount;
      cell.textContent = `Group: ${group} (Level: ${level})`;
      cell.appendChild(displayInput);

      const row = document.createElement("tr");
      row.setAttribute("data-group", group);
      row.setAttribute("data-group-level", String(level));
      row.appendChild(cell);

      // Record which parent group this sub-group header belongs to
      if (level > 0) {
        const firstRow = rows.row(nodes[0]).node() as HTMLTableRowElement;
        const parentGroups = getParentGroupsForRow(firstRow);
        for (const parentGroupRow of parentGroups) {
            parentGroupRow.addEventListener(GroupCollapseChangedEvent.eventName, (event) => {
                const target = event.target as HTMLTableRowElement;
                const collapsed = (event as GroupCollapseChangedEvent).detail.collapsed;
                updateParentGroupCollapseChange(row, target, collapsed);
            });
        }
      }

      for (const r of nodes) {
        const data = rows.row(r).data();
        data[5] = `Child of ${group}`;
        rows.row(r).data(data);
        r.setAttribute("data-group", group);
        row.addEventListener(GroupCollapseChangedEvent.eventName, (event) => {
          const target = event.target as HTMLTableRowElement;
          const collapsed = (event as GroupCollapseChangedEvent).detail
            .collapsed;

          updateParentGroupCollapseChange(r, target, collapsed);
        });
        const parentGroups = getParentGroupsForRow(r);
        parentGroups.push(row);
      }

      return row;
    },
  },
});

function updateParentGroupCollapseChange(
  groupRow: HTMLTableRowElement,
  parentRow: HTMLTableRowElement,
  collapsed: boolean,
) {
  const collapsedParents = getCollapsedSetForRow(groupRow);

  if (collapsed) {
    collapsedParents.add(parentRow);
  } else {
    collapsedParents.delete(parentRow);
  }

  if (collapsedParents.size > 0) {
    groupRow.style.display = "none";
  } else {
    groupRow.style.display = "";
  }
}

declare global {
  interface HTMLTableRowElement {
    _collapsedParents?: Set<HTMLTableRowElement>;
    _parentGroups?: HTMLTableRowElement[];
  }
}

function getCollapsedSetForRow(
  row: HTMLTableRowElement,
): Set<HTMLTableRowElement> {
  if (!row._collapsedParents) {
    row._collapsedParents = new Set<HTMLTableRowElement>();
  }
  return row._collapsedParents;
}

function getParentGroupsForRow(
  row: HTMLTableRowElement,
): HTMLTableRowElement[] {
  if (!row._parentGroups) {
    row._parentGroups = [];
  }
  return row._parentGroups;
}

function setTableCollapseState(table: HTMLTableElement, collapsed: boolean) {
    const groupHeaders = [...table.querySelectorAll("tr[data-group]")] as Array<HTMLTableRowElement>;

    for (const header of groupHeaders) {
        const input = header.querySelector("input[type=checkbox]") as HTMLInputElement | null;
        if (input) {
            input.checked = !collapsed;
            header.dispatchEvent(new GroupCollapseChangedEvent(collapsed));
        }
    }
}
