// import DataTable from "datatables.net-dt";
import DataTable from 'datatables.net-rowgroup-dt';


new DataTable("#example", {
    rowGroup: {
        dataSrc: [1, 2],
        startRender: (rows, group, level) => {
            const cell = document.createElement("td");
            cell.colSpan = 5;
            cell.textContent = `Group: ${group} (Level: ${level})`;

            const row = document.createElement("tr");
            row.setAttribute("data-group", group);
            row.appendChild(cell);

            const nodes = rows.rows().nodes().toArray() as HTMLTableRowElement[];
            console.log(group, nodes);
            for (const r of nodes) {
                r.setAttribute("data-parent-group", group);
                const data = rows.row(r).data();
                data[5] = `Child of ${group}`;
                rows.row(r).data(data);
            }

            return row;
        }
    }
});
