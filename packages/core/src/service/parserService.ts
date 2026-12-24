// A spreadsheet reads a cell that starts with one of these characters as a formula. In regions with
// `;` as the list separator it also splits the line at every `;` and ignores quotes that open in the
// middle of a cell, so a formula can start after a `;`, a tab or a line break inside the value.
// Apostrophes already in the value count too: export adds one and import removes one, so the text
// comes back exactly.
const formulaStart = `(?=["']*[=+\\-@\\t\\r＝＋－＠])`;
const formulaAtStart = new RegExp(`^${formulaStart}`);
const formulaInside = new RegExp(`[;\\t\\r\\n]${formulaStart}`, 'g');
const escapedFormulaAtStart = new RegExp(`^'${formulaStart}`);
const escapedFormulaInside = new RegExp(`([;\\t\\r\\n])'${formulaStart}`, 'g');

const escapeFormulas = (value: string) =>
    value.replace(formulaInside, "$&'").replace(formulaAtStart, "'");

const unescapeFormulas = (value: string) =>
    value.replace(escapedFormulaAtStart, '').replace(escapedFormulaInside, '$1');

export const csvStringToArray = (strData: string) => {
    if (!strData) {
        return [];
    }
    // TODO review and throw errors if format is wrong
    const objPattern = new RegExp(
        '(\\,|\\r?\\n|\\r|^)(?:"([^"]*(?:""[^"]*)*)"|([^\\,\\r\\n]*))',
        'gi'
    );
    let arrMatches = null;
    // The pattern consumes a leading delimiter, so the empty cell before it is added here.
    const arrData: string[][] = [/^[,\r\n]/.test(strData) ? [''] : []];

    while ((arrMatches = objPattern.exec(strData))) {
        if (arrMatches[1].length && arrMatches[1] !== ',') arrData.push([]);
        const value = arrMatches[2]?.replace(new RegExp('""', 'g'), '"') ?? arrMatches[3] ?? '';
        arrData[arrData.length - 1].push(unescapeFormulas(value));
    }
    return arrData;
};

export const arrayToCsvString = (arrData: string[][]) => {
    const formatRow = (row: string[]) => {
        return row
            .map(val => {
                val = escapeFormulas(val).replace(/"/g, '""');
                if (val.search(/([",\r\n])/g) >= 0) {
                    val = '"' + val + '"';
                }
                return val;
            })
            .join(',');
    };

    return arrData.map(formatRow).join('\n');
};

export const csvToDataUrl = (csv: string) =>
    'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
