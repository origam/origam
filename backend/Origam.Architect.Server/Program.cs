#region license
/*
Copyright 2005 - 2025 Advantage Solutions, s. r. o.

This file is part of ORIGAM (http://www.origam.org).

ORIGAM is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

ORIGAM is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with ORIGAM. If not, see <http://www.gnu.org/licenses/>.
*/
#endregion

using System.Text.Json.Serialization;
using Microsoft.Extensions.FileProviders;
using Origam.AI.Agent;
using Origam.Architect.Server.ArchitectLogic;
using Origam.Architect.Server.Configuration;
using Origam.Architect.Server.ControlAdapter;
using Origam.Architect.Server.Interfaces.Services;
using Origam.Architect.Server.ReturnModels;
using Origam.Architect.Server.Services;
using Origam.Architect.Server.Services.CollectionEditor;
using Origam.Architect.Server.Services.Move;
using Origam.Architect.Server.Services.ScreenEditor;
using Origam.Architect.Server.Services.SectionEditor;
using Origam.Architect.Server.Services.Wizards;
using Origam.Architect.Server.Services.Xslt;
using Origam.Extensions;
using Origam.OrigamEngine.ModelTransfer;
using Origam.Workbench.Services;

namespace Origam.Architect.Server;

public class Program
{
    public static void Main(string[] args)
    {
        var settings = ConfigurationManager.GetUserHomeConfiguration(
            origamSettingsPath: OrigamSettingsReader.DefaultPathToOrigamSettings
        );
        ConfigurationManager.SetActiveConfiguration(settings);
        var schema = new SchemaService();
        var workbench = new Workbench(schema, settings);
        workbench.InitializeDefaultServices();
        var modelVersionStatus = new ModelVersionService(settings).ConnectModel(workbench);

        var builder = WebApplication.CreateBuilder(args);
        builder.Services.AddSingleton(settings);
        builder.Services.AddSingleton(modelVersionStatus);
        if (!modelVersionStatus.IsNewerThanArchitect)
        {
            AddModelServices(builder, schema, workbench);
        }
        RunServer(builder, modelVersionStatus);
    }

    private static void AddModelServices(
        WebApplicationBuilder builder,
        SchemaService schema,
        Workbench workbench
    )
    {
        var deploymentService = ServiceManager.Services.GetService<IDeploymentService>();
        var persistence = ServiceManager.Services.GetService<IPersistenceService>();
        var documentation = ServiceManager.Services.GetService<IDocumentationService>();
        var businessServicesService =
            ServiceManager.Services.GetService<IBusinessServicesService>();

        builder.Services.AddSingleton(deploymentService);
        builder.Services.AddSingleton<GitNodeStatusService>();
        builder.Services.AddSingleton<NodeIconService>();
        builder.Services.AddSingleton<ModelTransactionRunner>();
        builder.Services.AddSingleton<TreeNodeFactory>();
        builder.Services.AddSingleton<IDataLookupService, DataLookupService>();
        builder.Services.AddSingleton<EditorPropertyFactory>();
        builder.Services.AddSingleton<PropertyParser>();
        builder.Services.AddSingleton<TabService>();
        builder.Services.AddSingleton<TreeService>();
        builder.Services.AddSingleton<TabResponseFactory>();
        builder.Services.AddTransient<XsltService>();
        builder.Services.AddSingleton<SearchService>();
        builder.Services.AddSingleton<ModelCheckService>();
        builder.Services.AddSingleton<LocalizationService>();
        builder.Services.AddSingleton<PanelControlFactory>();
        builder.Services.AddSingleton<SchemaNodeRetriever>();
        builder.Services.AddSingleton<MoveNodeResolver>();
        builder.Services.AddSingleton<SchemaItemDragDrop>();
        builder.Services.AddSingleton<MoveToPackage>();
        builder.Services.AddSingleton<MoveNodeFacade>();
        builder.Services.AddSingleton<PropertyEditorService>();
        builder.Services.AddSingleton<AncestorCollectionEditor>();
        builder.Services.AddSingleton<ChildItemCollectionEditor>();
        builder.Services.AddSingleton<CollectionEditorService>();
        builder.Services.AddSingleton<DropDownService>();
        builder.Services.AddSingleton<ItemTypeCatalogService>();
        builder.Services.AddSingleton<ApiControlFactory>();
        builder.Services.AddSingleton<SectionWidgetFactory>();
        builder.Services.AddSingleton<DesignerEditorService>();
        builder.Services.AddSingleton<ScreenToolbox>();
        builder.Services.AddSingleton<ScreenAutoLayout>();
        builder.Services.AddSingleton<ScreenEditorService>();
        builder.Services.AddSingleton<DeploymentVersionCurrentService>();
        builder.Services.AddSingleton<DeploymentScriptRunnerService>();
        builder.Services.AddSingleton<ControlAdapterFactory>();
        builder.Services.AddSingleton(schema);
        builder.Services.AddSingleton(workbench);
        builder.Services.AddSingleton(persistence);
        builder.Services.AddSingleton(documentation);
        builder.Services.AddSingleton(businessServicesService);
        builder.Services.AddSingleton<DocumentationHelperService>();
        builder.Services.AddSingleton<IAddToDeploymentService, AddToDeploymentService>();
        builder.Services.AddSingleton<IAddToModelService, AddToModelService>();
        builder.Services.AddSingleton<ModelGroupService>();
        builder.Services.AddSingleton<PackageService>();
        builder.Services.AddSingleton<PackageReferenceService>();
        builder.Services.AddSingleton<MenuItemService>();
        builder.Services.AddSingleton<FilterWizardService>();
        builder.Services.AddSingleton<ScreenWizardService>();
        builder.Services.AddSingleton<ScreenSectionWizardService>();
        builder.Services.AddSingleton<ScreenFromSectionWizardService>();
        builder.Services.AddSingleton<DataStructureWizardService>();
        builder.Services.AddSingleton<DataStructureSqlWizardService>();
        builder.Services.AddSingleton<LookupWizardService>();
        builder.Services.AddSingleton<MenuItemWizardService>();
        builder.Services.AddSingleton<RoleWizardService>();
        builder.Services.AddSingleton<WorkQueueWizardService>();
        builder.Services.AddSingleton<LocalizationChildEntityWizardService>();
        builder.Services.AddSingleton<IPlatformResolveService, PlatformResolveService>();
        builder.Services.AddSingleton<
            ISchemaDbCompareResultsService,
            SchemaDbCompareResultsService
        >();

        builder.Services.AddOrigamAiAgent();
    }

    private static void RunServer(
        WebApplicationBuilder builder,
        ModelVersionStatus modelVersionStatus
    )
    {
        builder.Services.AddEndpointsApiExplorer();
        builder.Services.AddSwaggerGen();
        builder
            .Services.AddControllers()
            .AddJsonOptions(options =>
            {
                options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
            });
        builder.Services.AddLogging(logging =>
        {
            logging.AddLog4Net();
        });

        var spaConfig = builder.Configuration.GetSectionOrThrow("SpaConfig").Get<SpaConfig>();
        builder.Services.AddSpaStaticFiles(configuration =>
        {
            configuration.RootPath = spaConfig.PathToClientApplication;
        });

        var app = builder.Build();
        app.UseSwagger();
        app.UseSwaggerUI();
        app.UseMiddleware<OrigamErrorHandlingMiddleware>();
        app.UseMiddleware<ServerIdentityMiddleware>();
        if (modelVersionStatus.IsNewerThanArchitect)
        {
            app.UseMiddleware<NewerModelMiddleware>();
        }
        app.UseStaticFiles();
        app.UseStaticFiles(
            new StaticFileOptions
            {
                FileProvider = new PhysicalFileProvider(NodeIconService.IconsDirectory),
                RequestPath = NodeIconService.RequestPath,
            }
        );
        app.UseSpaStaticFiles();
        app.MapControllers();
        app.UseSpa(spa =>
        {
            spa.Options.SourcePath = spaConfig.PathToClientApplication;
        });
        app.Run();
        SecurityManager.SetDIServiceProvider(((IApplicationBuilder)app).ApplicationServices);
    }
}
