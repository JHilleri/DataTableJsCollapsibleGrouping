// import DataTable from "datatables.net-dt";
import type { ApiRowsMethods } from "datatables.net-dt";
import DataTable from "datatables.net-rowgroup-dt";

const table = document.getElementById("example") as HTMLTableElement;

const tableApi = new DataTable(table, {
  rowGroup: {
    dataSrc: [1, 2],
    startRender: (rowsAsRow, group, level) => {
      const rows = rowsAsRow as unknown as ApiRowsMethods<any>;

      const displayInput = document.createElement("input");
      displayInput.type = "checkbox";
      displayInput.checked = true;
      displayInput.setAttribute("data-collapse-toggle-for", group);

      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = `Group: ${group} (Level: ${level})`;
      cell.appendChild(displayInput);

      const row = document.createElement("tr");
      row.setAttribute("data-group", group);
      row.appendChild(cell);

      const nodes = rows.nodes().toArray() as HTMLTableRowElement[];
      console.log(group, nodes);
      for (const r of nodes) {
        r.setAttribute("data-parent-group", group);
        const data = rows.row(r).data();
        data[5] = `Child of ${group}`;
        rows.row(r).data(data);
      }

      return row;
    },
  },
});

table.addEventListener("change", (event) => {
  const target = event.target as HTMLInputElement;

  if (target.matches('input[type="checkbox"][data-collapse-toggle-for]')) {
    const group = target.getAttribute("data-collapse-toggle-for");
    const rows = tableApi
      .rows(`[data-parent-group="${group}"]`)
      .nodes()
      .toArray() as HTMLTableRowElement[];

    for (const row of rows) {
      if (target.checked) {
        row.style.display = "";
      } else {
        row.style.display = "none";
      }
    }
  }
});
