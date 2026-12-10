import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { toPng, toSvg } from 'html-to-image';
import { Code2, Image, LayoutGrid, Loader2, Plus, RefreshCw } from 'lucide-react';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { generateDiagramDdl } from './ddlGenerator';
import { DdlPreviewModal } from './DdlPreviewModal';
import { applyDagreLayout } from './layout';
import { RelationEdge } from './RelationEdge';
import { RelationModal } from './RelationModal';
import { TableInspector } from './TableInspector';
import { TableNode } from './TableNode';
import type {
  BaselineTableSnapshot,
  DiagramColumn,
  DiagramRelationEdgeData,
  DiagramTableNodeData,
  ReferentialAction,
  RelationType,
} from './types';

const nodeTypes = { tableNode: TableNode };
const edgeTypes = { relationEdge: RelationEdge };

interface DiagramCanvasInnerProps {
  connectionId: string;
  schema: string;
}

const DiagramCanvasInner: React.FC<DiagramCanvasInnerProps> = ({ connectionId, schema }) => {
  const t = useT();
  const { theme, connections, loadTablesForSchema } = useAppStore();
  const conn = connections.find((c) => c.id === connectionId);
  const driver = conn?.driver ?? 'sqlite';

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<DiagramTableNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge<DiagramRelationEdgeData>>([]);
  const [baselineTables, setBaselineTables] = useState<Record<string, BaselineTableSnapshot>>({});
  const [loading, setLoading] = useState(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [pendingConnect, setPendingConnect] = useState<{
    sourceTable: string;
    sourceColumn: string;
    targetTable: string;
    targetColumn: string;
  } | null>(null);
  const [ddlOpen, setDdlOpen] = useState(false);

  const handleQuickAddColumn = useCallback((nodeId: string) => {
    setNodes((prev) =>
      prev.map((n) => {
        if (n.id !== nodeId) return n;
        const idx = n.data.columns.length + 1;
        const newCol: DiagramColumn = {
          id: `col-${crypto.randomUUID()}`,
          name: `kolon_${idx}`,
          dataType: 'TEXT',
          nullable: true,
          defaultValue: null,
          isPrimaryKey: false,
          isForeignKey: false,
          isUnique: false,
          isAutoIncrement: false,
          isNew: true,
        };
        return {
          ...n,
          data: {
            ...n.data,
            columns: [...n.data.columns, newCol],
          },
        };
      }),
    );
    setSelectedNodeId(nodeId);
  }, [setNodes]);

  const loadFromDatabase = useCallback(async () => {
    setLoading(true);
    try {
      const [tables, fks] = await Promise.all([
        window.pardusDb.db.listTables(connectionId, schema),
        window.pardusDb.db.getForeignKeys(connectionId, schema),
      ]);

      const rawNodes: Node<DiagramTableNodeData>[] = [];
      const baseline: Record<string, BaselineTableSnapshot> = {};

      for (const tbl of tables) {
        if (tbl.type !== 'table') continue;
        const cols = await window.pardusDb.db.getTableColumns(connectionId, schema, tbl.name);
        baseline[tbl.name] = {
          schema,
          tableName: tbl.name,
          columns: cols.map((c) => c.name),
        };
        rawNodes.push({
          id: tbl.name,
          type: 'tableNode',
          position: { x: 0, y: 0 },
          data: {
            schema,
            tableName: tbl.name,
            color: '#14B8A6',
            isNew: false,
            onQuickAddColumn: handleQuickAddColumn,
            columns: cols.map((c) => ({
              id: `${tbl.name}.${c.name}`,
              name: c.name,
              dataType: c.dataType,
              nullable: c.nullable,
              defaultValue: c.defaultValue,
              isPrimaryKey: c.isPrimaryKey,
              isForeignKey: c.isForeignKey,
              isUnique: c.isUnique,
              isAutoIncrement: c.isAutoIncrement,
              isNew: false,
            })),
          },
        });
      }

      const rawEdges: Edge<DiagramRelationEdgeData>[] = fks.map((fk) => ({
        id: fk.name,
        type: 'relationEdge',
        source: fk.sourceTable,
        sourceHandle: `source:${fk.sourceColumn}`,
        target: fk.targetTable,
        targetHandle: `target:${fk.targetColumn}`,
        data: {
          constraintName: fk.name,
          sourceTable: fk.sourceTable,
          sourceColumn: fk.sourceColumn,
          targetTable: fk.targetTable,
          targetColumn: fk.targetColumn,
          relationType: '1:N',
          onDelete: (fk.onDelete?.toUpperCase() as ReferentialAction) || 'NO ACTION',
          onUpdate: (fk.onUpdate?.toUpperCase() as ReferentialAction) || 'NO ACTION',
          isNew: false,
        },
      }));

      const laidOut = applyDagreLayout(rawNodes, rawEdges, 'LR');
      setBaselineTables(baseline);
      setNodes(laidOut);
      setEdges(rawEdges);
      setSelectedNodeId(null);
    } finally {
      setLoading(false);
    }
  }, [connectionId, schema, handleQuickAddColumn, setNodes, setEdges]);

  useEffect(() => {
    void loadFromDatabase();
  }, [loadFromDatabase]);

  const addNewTable = useCallback(
    (pos?: { x: number; y: number }) => {
      const idx = nodes.length + 1;
      const tableName = `yeni_tablo_${idx}`;
      const newNode: Node<DiagramTableNodeData> = {
        id: tableName,
        type: 'tableNode',
        position: pos ?? { x: 120 + idx * 30, y: 120 + idx * 25 },
        data: {
          schema,
          tableName,
          color: '#38BDF8',
          isNew: true,
          onQuickAddColumn: handleQuickAddColumn,
          columns: [
            {
              id: `col-${crypto.randomUUID()}`,
              name: 'id',
              dataType: 'INTEGER',
              nullable: false,
              defaultValue: null,
              isPrimaryKey: true,
              isForeignKey: false,
              isUnique: true,
              isAutoIncrement: true,
              isNew: true,
            },
          ],
        },
      };
      setNodes((prev) => [...prev, newNode]);
      setSelectedNodeId(newNode.id);
    },
    [nodes.length, schema, handleQuickAddColumn, setNodes],
  );

  const handleAutoLayout = () => {
    setNodes((prev) => applyDagreLayout(prev, edges, 'LR'));
  };

  const handleConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) {
      return;
    }
    const sourceColumn = (connection.sourceHandle ?? '').replace(/^source:/, '') || 'id';
    const targetColumn = (connection.targetHandle ?? '').replace(/^target:/, '') || 'id';

    setPendingConnect({
      sourceTable: connection.source,
      sourceColumn,
      targetTable: connection.target,
      targetColumn,
    });
  }, []);

  const handleConfirmRelation = ({
    relationType,
    onDelete,
    onUpdate,
  }: {
    relationType: RelationType;
    onDelete: ReferentialAction;
    onUpdate: ReferentialAction;
  }) => {
    if (!pendingConnect) return;
    const { sourceTable, sourceColumn, targetTable, targetColumn } = pendingConnect;

    if (relationType === 'N:M') {
      const junctionName = `${sourceTable}_${targetTable}`;
      const leftFkCol = `${sourceTable}_id`;
      const rightFkCol = `${targetTable}_id`;

      const srcNode = nodes.find((n) => n.id === sourceTable);
      const tgtNode = nodes.find((n) => n.id === targetTable);
      const midX = ((srcNode?.position.x ?? 100) + (tgtNode?.position.x ?? 400)) / 2;
      const midY = ((srcNode?.position.y ?? 100) + (tgtNode?.position.y ?? 200)) / 2 + 120;

      const junctionNode: Node<DiagramTableNodeData> = {
        id: junctionName,
        type: 'tableNode',
        position: { x: midX, y: midY },
        data: {
          schema,
          tableName: junctionName,
          color: '#F59E0B',
          isNew: true,
          onQuickAddColumn: handleQuickAddColumn,
          columns: [
            {
              id: `col-${crypto.randomUUID()}`,
              name: leftFkCol,
              dataType: 'INTEGER',
              nullable: false,
              defaultValue: null,
              isPrimaryKey: true,
              isForeignKey: true,
              isUnique: false,
              isAutoIncrement: false,
              isNew: true,
            },
            {
              id: `col-${crypto.randomUUID()}`,
              name: rightFkCol,
              dataType: 'INTEGER',
              nullable: false,
              defaultValue: null,
              isPrimaryKey: true,
              isForeignKey: true,
              isUnique: false,
              isAutoIncrement: false,
              isNew: true,
            },
          ],
        },
      };

      const edge1: Edge<DiagramRelationEdgeData> = {
        id: `fk_${junctionName}_${leftFkCol}`,
        type: 'relationEdge',
        source: junctionName,
        sourceHandle: `source:${leftFkCol}`,
        target: sourceTable,
        targetHandle: `target:${sourceColumn}`,
        data: {
          constraintName: `fk_${junctionName}_${leftFkCol}`,
          sourceTable: junctionName,
          sourceColumn: leftFkCol,
          targetTable: sourceTable,
          targetColumn: sourceColumn,
          relationType: '1:N',
          onDelete,
          onUpdate,
          isNew: true,
        },
      };

      const edge2: Edge<DiagramRelationEdgeData> = {
        id: `fk_${junctionName}_${rightFkCol}`,
        type: 'relationEdge',
        source: junctionName,
        sourceHandle: `source:${rightFkCol}`,
        target: targetTable,
        targetHandle: `target:${targetColumn}`,
        data: {
          constraintName: `fk_${junctionName}_${rightFkCol}`,
          sourceTable: junctionName,
          sourceColumn: rightFkCol,
          targetTable: targetTable,
          targetColumn: targetColumn,
          relationType: '1:N',
          onDelete,
          onUpdate,
          isNew: true,
        },
      };

      setNodes((prev) => [...prev, junctionNode]);
      setEdges((prev) => [...prev, edge1, edge2]);
      setPendingConnect(null);
      return;
    }

    const constraintName = `fk_${sourceTable}_${sourceColumn}_${targetTable}`;
    const newEdge: Edge<DiagramRelationEdgeData> = {
      id: `${constraintName}_${Date.now()}`,
      type: 'relationEdge',
      source: sourceTable,
      sourceHandle: `source:${sourceColumn}`,
      target: targetTable,
      targetHandle: `target:${targetColumn}`,
      data: {
        constraintName,
        sourceTable,
        sourceColumn,
        targetTable,
        targetColumn,
        relationType,
        onDelete,
        onUpdate,
        isNew: true,
      },
    };

    setEdges((prev) => [...prev, newEdge]);
    setPendingConnect(null);
  };

  const handleUpdateTable = (
    nodeId: string,
    updater: (prev: DiagramTableNodeData) => DiagramTableNodeData,
  ) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, data: updater(n.data) } : n)),
    );
  };

  const handleDeleteNewTable = (nodeId: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setSelectedNodeId(null);
  };

  const ddlResult = useMemo(() => {
    return generateDiagramDdl(
      driver,
      baselineTables,
      nodes.map((n) => n.data),
      edges.map((e) => e.data).filter((d): d is DiagramRelationEdgeData => Boolean(d)),
    );
  }, [driver, baselineTables, nodes, edges]);

  const handleApplyDdl = async (executableStatements: string[]) => {
    for (const stmt of executableStatements) {
      await window.pardusDb.db.executeQuery(connectionId, crypto.randomUUID(), stmt);
    }
    await loadTablesForSchema(connectionId, schema);
    await loadFromDatabase();
  };

  const handleExportImage = async (format: 'png' | 'svg') => {
    const viewport = document.querySelector('.react-flow__viewport') as HTMLElement | null;
    if (!viewport) return;
    const bg = theme === 'dark' ? '#0E1116' : '#F7F8FA';
    const dataUrl =
      format === 'png'
        ? await toPng(viewport, { backgroundColor: bg, pixelRatio: 2 })
        : await toSvg(viewport, { backgroundColor: bg });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `er_diyagram_${schema}.${format}`;
    a.click();
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas">
      {/* Üst Araç Çubuğu */}
      <div className="h-10 px-3 border-b border-border bg-surface flex items-center justify-between gap-2 shrink-0 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => addNewTable()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-accent/15 hover:bg-accent/25 border border-accent/30 text-accent font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('diagram.newTable')}
          </button>

          <button
            type="button"
            onClick={handleAutoLayout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-fk-cyan" />
            {t('diagram.autoLayout')}
          </button>

          <button
            type="button"
            onClick={() => void loadFromDatabase()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-text-muted hidden lg:inline">
            {t('diagram.dragHint')}
          </span>
          <button
            type="button"
            onClick={() => void handleExportImage('png')}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
          >
            <Image className="w-3.5 h-3.5 text-text-secondary" />
            {t('diagram.exportPng')}
          </button>

          <button
            type="button"
            onClick={() => void handleExportImage('svg')}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-border bg-elevated hover:bg-canvas text-text-primary"
          >
            <Image className="w-3.5 h-3.5 text-text-secondary" />
            {t('diagram.exportSvg')}
          </button>

          <button
            type="button"
            onClick={() => setDdlOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent hover:bg-accent-hover text-slate-950 font-semibold"
          >
            <Code2 className="w-3.5 h-3.5" />
            {t('diagram.previewDdl')}
            {ddlResult.changeCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-slate-950/20 font-mono text-[10px] tabular-nums">
                {ddlResult.changeCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Ana Tuval + Sağ Inspector */}
      <div className="flex-1 flex min-h-0 relative">
        {loading && nodes.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-text-muted gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-accent" />
            <span>{t('common.loading')}</span>
          </div>
        ) : (
          <div
            className="flex-1 h-full"
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).classList.contains('react-flow__pane')) {
                addNewTable();
              }
            }}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={handleConnect}
              onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
              onPaneClick={() => setSelectedNodeId(null)}
              fitView
              minZoom={0.25}
              maxZoom={2}
            >
              <Background gap={20} size={1} color={theme === 'dark' ? '#262D38' : '#CBD5E1'} />
              <Controls />
              <MiniMap
                pannable
                zoomable
                nodeColor={(n) => ((n.data as DiagramTableNodeData)?.isNew ? '#38BDF8' : '#14B8A6')}
              />
            </ReactFlow>
          </div>
        )}

        {selectedNode && (
          <TableInspector
            nodeId={selectedNode.id}
            data={selectedNode.data}
            onUpdateTable={handleUpdateTable}
            onDeleteNewTable={handleDeleteNewTable}
            onClose={() => setSelectedNodeId(null)}
          />
        )}
      </div>

      {pendingConnect && (
        <RelationModal
          open={Boolean(pendingConnect)}
          sourceTable={pendingConnect.sourceTable}
          sourceColumn={pendingConnect.sourceColumn}
          targetTable={pendingConnect.targetTable}
          targetColumn={pendingConnect.targetColumn}
          onConfirm={handleConfirmRelation}
          onCancel={() => setPendingConnect(null)}
        />
      )}

      <DdlPreviewModal
        open={ddlOpen}
        sql={ddlResult.fullSql}
        statements={ddlResult.statements}
        onClose={() => setDdlOpen(false)}
        onApply={handleApplyDdl}
      />
    </div>
  );
};

export const DiagramCanvas: React.FC<DiagramCanvasInnerProps> = (props) => (
  <ReactFlowProvider>
    <DiagramCanvasInner {...props} />
  </ReactFlowProvider>
);
