export type RelationType = '1:1' | '1:N' | 'N:M';

export type ReferentialAction = 'CASCADE' | 'SET NULL' | 'RESTRICT' | 'NO ACTION';

export interface DiagramColumn {
  id: string;
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  isUnique: boolean;
  isAutoIncrement: boolean;
  isNew?: boolean;
}

export interface DiagramTableNodeData extends Record<string, unknown> {
  schema: string;
  tableName: string;
  color: string;
  isNew: boolean;
  columns: DiagramColumn[];
  onQuickAddColumn?: (nodeId: string) => void;
}

export interface DiagramRelationEdgeData extends Record<string, unknown> {
  constraintName: string;
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  relationType: RelationType;
  onDelete: ReferentialAction;
  onUpdate: ReferentialAction;
  isNew: boolean;
}

export interface BaselineTableSnapshot {
  schema: string;
  tableName: string;
  columns: string[];
}
